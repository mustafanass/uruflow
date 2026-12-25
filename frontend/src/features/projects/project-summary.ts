import type { Agent, Project, Snapshot } from '@/shared/types'
import type { ConfigState } from '@/shared/types/observation'

import { count, services } from '../../shared/utils/format.ts'
import { statusTone } from '../../shared/utils/status.ts'
import {
  containerWorkload,
  isFailing,
  isReady,
  serviceLabel,
  type Workload,
} from '../containers/workload.ts'
import { isFinished } from '../releases/release-summary.ts'

export interface ProjectSummary {
  project: Project
  state: string
  config: ConfigState
  workloads: Workload[]
  troubleElsewhere: boolean
}

export interface ProjectNote {
  subject?: string
  text: string
  tone: string
}

const attentionStates = new Set(['degraded', 'failed', 'unknown'])
const releaseStates = new Map([
  ['pending', 'Waiting to deploy'],
  ['building', 'Building'],
  ['deploying', 'Deploying'],
])

export function needsAttention(state: string) {
  return attentionStates.has(state)
}

export function awaitsDeploy(config: ConfigState) {
  return config === 'changed' || config === 'undeployed'
}

export function isDeploying(state: string) {
  return releaseStates.has(state)
}

export function isTroubled(workload: Workload) {
  return isFailing(workload) || isLost(workload)
}

function isLost(workload: Workload) {
  return workload.state === 'unknown'
}

function isStopped(workload: Workload) {
  return workload.state === 'stopped'
}

export function compareProjects(first: ProjectSummary, second: ProjectSummary) {
  return (
    projectPriority(first) - projectPriority(second) ||
    first.project.name.localeCompare(second.project.name)
  )
}

export function projectPriority(summary: ProjectSummary) {
  if (needsAttention(summary.state)) {
    return 0
  }
  return awaitsDeploy(summary.config) ? 1 : 2
}

export function projectSummary(
  project: Project,
  snapshot: Snapshot,
): ProjectSummary {
  return {
    project,
    state: snapshot.project_states[project.name],
    config: snapshot.config_states[project.name],
    workloads: [...projectWorkloads(project, snapshot).values()].flat(),
    troubleElsewhere: false,
  }
}

export function projectWorkloads(project: Project, snapshot: Snapshot) {
  const placements = new Map<string, Workload[]>()
  const observed = snapshot.containers.filter(
    (container) => container.project === project.name,
  )
  const runners = project.workflow === 'build_only' ? [] : project.runners || []

  for (const { name } of services(project)) {
    for (const agentID of runners) {
      const workloads = placements.get(agentID) || []
      placements.set(agentID, workloads)
      const instances = observed.filter(
        (container) =>
          container.agent_id === agentID && (container.service || '') === name,
      )
      for (const container of instances) {
        workloads.push(containerWorkload(container, snapshot))
      }
      if (!instances.length) {
        workloads.push(emptyWorkload(project, name, agentID, snapshot))
      }
    }
  }

  for (const container of observed) {
    const workload = containerWorkload(container, snapshot)
    if (workload.configured) {
      continue
    }
    const workloads = placements.get(container.agent_id) || []
    placements.set(container.agent_id, workloads)
    workloads.push(workload)
  }
  return placements
}

function emptyWorkload(
  project: Project,
  service: string,
  agentID: string,
  snapshot: Snapshot,
): Workload {
  const placement = snapshot.empty_placements[project.name]?.find(
    (candidate) =>
      candidate.service === service && candidate.agent_id === agentID,
  )
  return {
    key: 'service/' + agentID + '/' + service,
    project: project.name,
    service: service || project.name,
    agentID,
    state: placement?.state || 'unknown',
    configured: true,
    measured: false,
    memoryShare: null,
  }
}

export function projectUsage(workloads: Workload[]) {
  let measured = false
  let cpu = 0
  let memory = 0
  for (const workload of workloads) {
    if (!workload.measured || !workload.container) {
      continue
    }
    measured = true
    cpu += workload.container.cpu_percent
    memory += workload.container.memory_usage
  }
  return measured ? { cpu, memory } : null
}

export function projectShares(
  usage: ReturnType<typeof projectUsage>,
  workloads: Workload[],
  agents: Agent[],
) {
  const used = new Set<string>()
  for (const workload of workloads) {
    if (workload.measured) {
      used.add(workload.agentID)
    }
  }
  let cores = 0
  let memory = 0
  for (const agent of agents) {
    if (used.has(agent.id)) {
      cores += agent.metrics?.cpu_cores || 0
      memory += agent.metrics?.memory_total || 0
    }
  }
  return {
    cpu: usage && cores ? usage.cpu / cores : null,
    memory: usage && memory ? (usage.memory / memory) * 100 : null,
  }
}

export function projectReleases(project: Project, snapshot: Snapshot) {
  const releases = snapshot.releases.filter(
    (release) => release.project === project.name,
  )
  return {
    latest: releases.at(0),
    active: releases.find((release) => !isFinished(release)),
    deployed: releases.find((release) => release.status === 'succeeded'),
  }
}

function progressNote({ state, config }: ProjectSummary): ProjectNote | null {
  const release = releaseStates.get(state)
  if (release) {
    return { text: release, tone: 'warn' }
  }
  return config === 'undeployed'
    ? { text: 'Never deployed', tone: 'neutral' }
    : null
}

export function healthNote(summary: ProjectSummary): ProjectNote | null {
  const { workloads, project } = summary
  const progress = progressNote(summary)
  if (progress) {
    return progress
  }

  const failing = workloads.filter(isFailing)
  if (failing.length === 1) {
    return {
      subject: serviceLabel(failing[0].service, project),
      text: failing[0].state,
      tone: statusTone(failing[0].state),
    }
  }
  if (failing.length) {
    const broken = failing.some(
      (workload) => statusTone(workload.state) === 'bad',
    )
    return {
      text: `${failing.length} ${workloadNoun(workloads)}s not ready`,
      tone: broken ? 'bad' : 'warn',
    }
  }
  if (workloads.some(isLost)) {
    return { text: 'Not reporting', tone: 'neutral' }
  }
  if (summary.state === 'stopped') {
    return { text: 'Stopped', tone: 'neutral' }
  }
  if (summary.troubleElsewhere) {
    return { text: 'Problem elsewhere', tone: 'warn' }
  }
  return null
}

export function projectNote(summary: ProjectSummary): ProjectNote {
  const note = healthNote(summary)
  if (note) {
    return note
  }
  if (summary.config === 'changed') {
    return { text: 'Changes not deployed', tone: 'warn' }
  }
  const { state, workloads } = summary
  const finished =
    workloads.length > 0 &&
    workloads.every((workload) => workload.state === 'completed')
  return { text: finished ? 'finished' : state, tone: statusTone(state) }
}

export function noteText({ subject, text }: ProjectNote) {
  return [subject, text].filter(Boolean).join(' ')
}

export function groupWorkloads({ workloads }: ProjectSummary) {
  const failing: Workload[] = []
  const steady: Workload[] = []
  for (const workload of workloads) {
    if (isFailing(workload)) {
      failing.push(workload)
    } else {
      steady.push(workload)
    }
  }
  return { failing, steady }
}

export function projectStatement(summary: ProjectSummary): ProjectNote {
  const { workloads, state, config } = summary
  const progress = progressNote(summary)
  if (progress) {
    return progress
  }

  const failing = workloads.filter(isFailing)
  if (failing.length) {
    const down = failing.filter(
      (workload) => statusTone(workload.state) === 'bad',
    )
    const verb = failing.length === 1 ? 'is' : 'are'
    const problem = down.length === failing.length ? 'down' : 'not ready'
    return {
      text: `${failing.length} of ${count(workloads.length, workloadNoun(workloads))} ${verb} ${problem}`,
      tone: down.length ? 'bad' : 'warn',
    }
  }
  if (!workloads.length) {
    return {
      text: state === 'built' ? 'Built, nothing to run' : 'No services here',
      tone: 'neutral',
    }
  }
  if (workloads.some(isLost)) {
    return { text: 'Not reporting', tone: 'neutral' }
  }
  if (workloads.some(isStopped)) {
    return { text: stoppedText(workloads), tone: 'neutral' }
  }
  if (summary.troubleElsewhere) {
    return {
      text: 'Running here, with a problem on another machine',
      tone: 'warn',
    }
  }
  if (config === 'changed') {
    return { text: 'Running, with saved changes to deploy', tone: 'warn' }
  }
  return { text: readyText(workloads), tone: 'neutral' }
}

function workloadNoun(workloads: Workload[]) {
  const names = new Set(workloads.map((workload) => workload.service))
  return names.size < workloads.length ? 'container' : 'service'
}

function stoppedText(workloads: Workload[]) {
  const running = workloads.filter(
    (workload) => isReady(workload) && workload.state !== 'completed',
  )
  if (!running.length) {
    return 'Stopped'
  }
  const stopped = workloads.filter(isStopped)
  const noun = workloadNoun(workloads)
  return `${count(running.length, noun)} running, ${stopped.length} stopped`
}

function readyText(workloads: Workload[]) {
  const noun = workloadNoun(workloads)
  const jobs = workloads.filter((workload) => workload.state === 'completed')
  const running = workloads.filter(isReady).length - jobs.length
  if (!running) {
    return count(jobs.length, 'job') + ' done'
  }
  if (jobs.length) {
    return (
      count(running, noun) + ' running, ' + count(jobs.length, 'job') + ' done'
    )
  }
  if (running === 1) {
    return 'Running'
  }
  return running === 2
    ? `Both ${noun}s are running`
    : `All ${running} ${noun}s are running`
}
