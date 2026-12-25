import type {
  Agent,
  Container,
  Project,
  ServiceCheck,
  Snapshot,
} from '@/shared/types'

import {
  containerState,
  count,
  fresh,
  services,
} from '../../shared/utils/format.ts'
import { statusTone } from '../../shared/utils/status.ts'

export interface Workload {
  key: string
  project: string
  service: string
  agentID: string
  state: string
  configured: boolean
  measured: boolean
  memoryShare: number | null
  container?: Container
  check?: ServiceCheck
}

type BlockTone = ReturnType<typeof statusTone> | 'done'

const readyStates = new Set(['running', 'healthy', 'completed'])
const idleStates = new Set(['unknown', 'undeployed', 'stopped'])
const exitReasons = new Map([
  [0, 'It ended without an error'],
  [126, 'Its command could not be run'],
  [127, 'Its command was not found'],
  [137, 'It was killed'],
  [139, 'It crashed with a memory fault'],
  [143, 'It was asked to stop'],
])

export function isReady(workload: Workload) {
  return readyStates.has(workload.state)
}

export function blockTone(workload: Workload): BlockTone {
  return workload.state === 'completed' ? 'done' : statusTone(workload.state)
}

export function isFailing(workload: Workload) {
  return !isReady(workload) && !idleStates.has(workload.state)
}

export function containerWorkload(
  container: Container,
  snapshot: Snapshot,
): Workload {
  const agent = snapshot.agents.find(
    (candidate) => candidate.id === container.agent_id,
  )
  const measured =
    container.stats_available && fresh(agent, container.observed_at)
  return {
    key: 'container/' + container.agent_id + '/' + container.id,
    project: container.project,
    service: container.service || container.project || container.name,
    agentID: container.agent_id,
    state: containerState(container, snapshot),
    configured: isConfigured(container, snapshot),
    measured,
    memoryShare: measured ? memoryShare(container, agent) : null,
    container,
    check: snapshot.checks.find(
      (check) =>
        check.agent_id === container.agent_id &&
        check.project === container.project &&
        check.service === (container.service || ''),
    ),
  }
}

function isConfigured(container: Container, snapshot: Snapshot) {
  if (!container.project) {
    return true
  }
  const project = snapshot.projects.find(
    (candidate) => candidate.name === container.project,
  )
  if (!project || project.workflow === 'build_only') {
    return false
  }
  return (
    !!project.runners?.includes(container.agent_id) &&
    services(project).some(
      (service) => service.name === (container.service || ''),
    )
  )
}

function memoryShare(container: Container, agent: Agent | undefined) {
  const capacity = container.memory_limit || agent?.metrics?.memory_total
  return capacity
    ? Math.min(100, (container.memory_usage / capacity) * 100)
    : null
}

export function cpuShare(container: Container, agent: Agent | undefined) {
  const cores = agent?.metrics?.cpu_cores
  return cores ? Math.min(100, container.cpu_percent / cores) : null
}

export function compareWorkloads(first: Workload, second: Workload) {
  return (
    workloadPriority(first) - workloadPriority(second) ||
    first.project.localeCompare(second.project) ||
    first.service.localeCompare(second.service)
  )
}

export function workloadPriority(workload: Workload) {
  if (isFailing(workload)) {
    return statusTone(workload.state) === 'bad' ? 0 : 1
  }
  return isReady(workload) && workload.configured ? 3 : 2
}

export function workloadNote(workload: Workload) {
  const details = workload.container?.details
  if (!workload.configured) {
    return 'Not in current config'
  }
  if (workload.state === 'completed') {
    return 'Job done'
  }
  if (workload.state === 'unknown') {
    return 'Not reporting'
  }
  if (workload.state === 'undeployed') {
    return 'Not deployed'
  }
  if (workload.state === 'stopped') {
    return 'Stopped'
  }
  if (workload.state === 'restarting' && workload.container?.restart_count) {
    return 'restarted ' + count(workload.container.restart_count, 'time')
  }
  if (workload.state === 'exited' && details?.oom_killed) {
    return 'out of memory'
  }
  if (workload.state === 'exited' && details) {
    return 'exited, code ' + details.exit_code
  }
  return isReady(workload) ? '' : workload.state
}

export function workloadStatement({ state, container }: Workload) {
  const details = container?.details
  switch (state) {
    case 'completed':
      return 'Job done'
    case 'unknown':
      return 'Not reporting'
    case 'undeployed':
      return 'Not deployed yet'
    case 'missing':
      return 'Its container was not found'
    case 'starting':
      return 'Starting, waiting for its health check'
    case 'unhealthy':
      return 'Running, but its health check fails'
    case 'restarting':
      return container?.restart_count
        ? 'Restarting, ' + count(container.restart_count, 'time') + ' so far'
        : 'Restarting'
    case 'exited':
      if (!details) {
        return 'Stopped'
      }
      return details.oom_killed
        ? 'Stopped, out of memory'
        : 'Stopped with exit code ' + details.exit_code
    default:
      return state.charAt(0).toUpperCase() + state.slice(1)
  }
}

export function dependents(service: string, project: Project) {
  const names: string[] = []
  for (const candidate of services(project)) {
    const dependencies = candidate.depends_on || []
    if (dependencies.some((dependency) => dependency.service === service)) {
      names.push(serviceLabel(candidate.name, project))
    }
  }
  return names
}

export function failureReason(workload: Workload) {
  const detail = failureDetail(workload)
  const details = workload.container?.details
  if (detail || !details || details.oom_killed) {
    return detail
  }
  return workload.state === 'exited' || workload.state === 'restarting'
    ? exitReasons.get(details.exit_code) || ''
    : ''
}

export function failureDetail(workload: Workload) {
  const details = workload.container?.details
  if (workload.state !== 'unhealthy') {
    return firstLine(details?.error)
  }
  if (workload.check?.error) {
    return workload.check.error
  }
  const failures = (details?.probes || []).filter(
    (probe) => probe.exit_code !== 0,
  )
  return firstLine(failures.at(-1)?.output)
}

function firstLine(text = '') {
  return text.trim().split('\n')[0]
}

export function serviceLabel(service: string, project: Project) {
  if (service === project.name) {
    return projectLabel(project)
  }
  const prefix = projectLabel(project) + '-'
  return service.startsWith(prefix) ? service.slice(prefix.length) : service
}

export function projectLabel(project: Project) {
  const suffix = '-' + project.env
  return project.env && project.name.endsWith(suffix)
    ? project.name.slice(0, -suffix.length)
    : project.name
}
