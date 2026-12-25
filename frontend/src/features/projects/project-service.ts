import type { Project, Service } from '@/shared/types'

import { services } from '../../shared/utils/format.ts'
import { statusTone } from '../../shared/utils/status.ts'
import {
  isFailing,
  serviceLabel,
  type Workload,
  workloadNote,
  workloadPriority,
} from '../containers/workload.ts'
import type { ProjectNote, ProjectSummary } from './project-summary.ts'

export interface ProjectService {
  name: string
  label: string
  definition?: Service
  workloads: Workload[]
  needs: string[]
  neededBy: string[]
}

export function projectServices({ project, workloads }: ProjectSummary) {
  const found = new Map<string, ProjectService>()
  for (const definition of services(project)) {
    const name = definition.name || project.name
    found.set(name, createService(name, project, definition))
  }
  for (const service of [...found.values()]) {
    for (const dependency of service.definition?.depends_on || []) {
      const needed = found.get(dependency.service)
      if (needed && needed !== service) {
        service.needs.push(needed.name)
        needed.neededBy.push(service.name)
      }
    }
  }
  for (const workload of workloads) {
    const service =
      found.get(workload.service) || createService(workload.service, project)
    service.workloads.push(workload)
    found.set(workload.service, service)
  }
  return found
}

function createService(
  name: string,
  project: Project,
  definition?: Service,
): ProjectService {
  return {
    name,
    label: serviceLabel(name, project),
    definition,
    workloads: [],
    needs: [],
    neededBy: [],
  }
}

export function servicePriority({ workloads }: ProjectService) {
  return Math.min(...workloads.map(workloadPriority))
}

export function isServiceFailing({ workloads }: ProjectService) {
  return workloads.some(isFailing)
}

export function serviceNote(
  { workloads }: ProjectService,
  projectState: string,
): ProjectNote | null {
  if (!workloads.length) {
    return {
      text: projectState === 'built' ? 'Built' : 'Not running anywhere',
      tone: 'neutral',
    }
  }
  const failing = workloads.filter(isFailing)
  const broken = failing.find(
    (workload) => statusTone(workload.state) === 'bad',
  )
  const worst = broken || failing.at(0)
  const tone = worst ? statusTone(worst.state) : 'neutral'
  if (failing.length && workloads.length > 1) {
    return { text: `${failing.length} of ${workloads.length} not ready`, tone }
  }
  const noted = worst || workloads.find(workloadNote)
  return noted ? { text: workloadNote(noted), tone } : null
}

export function serviceKind(
  { definition }: ProjectService,
  { git_url }: Project,
) {
  if (!definition) {
    return ''
  }
  const job = definition.mode === 'job'
  if (definition.image) {
    const [image] = definition.image.split('@')
    return (job ? 'Job from image ' : 'Image ') + image
  }
  const repository = repositoryName(definition.git_url || git_url)
  if (!repository) {
    return job ? 'Job' : ''
  }
  const { dockerfile } = definition
  const source =
    dockerfile && dockerfile !== 'Dockerfile'
      ? repository + ', ' + dockerfile
      : repository
  return (job ? 'Job built from ' : 'Built from ') + source
}

function repositoryName(url = '') {
  const address = url.replace(/\/+$/, '').replace(/\.git$/, '')
  const parts = address.split(/[/:]/)
  return parts.slice(-2).filter(Boolean).join('/')
}
