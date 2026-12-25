import type { Agent, Project, Snapshot } from '@/shared/types'
import type { ConfigState } from '@/shared/types/observation'

import { isOnline } from '../../shared/utils/agents.ts'
import {
  awaitsDeploy,
  compareProjects,
  healthNote,
  isTroubled,
  needsAttention,
  type ProjectNote,
  type ProjectSummary,
  projectWorkloads,
} from '../projects/project-summary.ts'

export type ProjectFilter = 'all' | 'attention' | 'undeployed'

export interface MachineProject extends ProjectSummary {
  key: string
}

export interface Machine {
  agent?: Agent
  projects: MachineProject[]
  building: Project[]
  otherContainers: number
}

const smallMachineProjects = 2
const smallProjectServices = 6

export function matchesFilter(
  state: string,
  config: ConfigState,
  filter: ProjectFilter,
) {
  switch (filter) {
    case 'attention':
      return needsAttention(state)
    case 'undeployed':
      return awaitsDeploy(config)
    case 'all':
      return true
  }
}

export function isSmall(machine: Machine) {
  return (
    machine.projects.length <= smallMachineProjects &&
    machine.projects.every(
      (entry) => entry.workloads.length <= smallProjectServices,
    )
  )
}

export function machineMap(snapshot: Snapshot): Machine[] {
  const machines = new Map<string, Machine>()
  for (const agent of snapshot.agents) {
    machines.set(agent.id, {
      agent,
      projects: [],
      building: [],
      otherContainers: 0,
    })
  }
  const unplaced: Machine = { projects: [], building: [], otherContainers: 0 }
  const projectNames = new Set<string>()

  for (const project of snapshot.projects) {
    projectNames.add(project.name)
    const placements = projectWorkloads(project, snapshot)
    if (!placements.size) {
      placements.set(project.builder, [])
    }
    const troubled = [...placements.keys()].filter((agentID) =>
      placements.get(agentID)?.some(isTroubled),
    )
    for (const [agentID, workloads] of placements) {
      const machine = machines.get(agentID) || unplaced
      const existing = machine.projects.find(
        (entry) => entry.project.name === project.name,
      )
      if (existing) {
        existing.workloads.push(...workloads)
        continue
      }
      machine.projects.push({
        key: (machine.agent?.id || '') + '/' + project.name,
        project,
        state: snapshot.project_states[project.name],
        config: snapshot.config_states[project.name],
        workloads,
        troubleElsewhere: troubled.some((other) => other !== agentID),
      })
    }
  }

  for (const container of snapshot.containers) {
    const machine = machines.get(container.agent_id)
    if (machine && !projectNames.has(container.project)) {
      machine.otherContainers++
    }
  }

  for (const release of snapshot.releases) {
    const project = snapshot.projects.find(
      (candidate) => candidate.name === release.project,
    )
    if (project && release.status === 'building') {
      machines.get(release.builder)?.building.push(project)
    }
  }

  const result = [...machines.values()]
  if (unplaced.projects.length) {
    result.push(unplaced)
  }
  for (const machine of result) {
    machine.projects.sort(compareProjects)
  }
  return result.sort(
    (first, second) => machinePriority(first) - machinePriority(second),
  )
}

function machinePriority(machine: Machine) {
  if (machine.projects.some((entry) => needsAttention(entry.state))) {
    return 0
  }
  if (machine.projects.length) {
    return 1
  }
  if (!isOnline(machine.agent)) {
    return 2
  }
  return machine.building.length ? 3 : 4
}

export function tileNote(entry: MachineProject): ProjectNote | null {
  const note = healthNote(entry)
  if (note) {
    return note
  }
  if (entry.config === 'changed') {
    return { text: 'Changes not deployed', tone: 'warn' }
  }
  return entry.state === 'built' ? { text: 'Built', tone: 'good' } : null
}
