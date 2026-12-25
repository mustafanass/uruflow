import type {
  Agent,
  ConfigChange,
  ConfigState,
  Container,
  Project,
} from '@/shared/types'

import { agentName } from '../../shared/utils/agents.ts'
import { bytes, services } from '../../shared/utils/format.ts'
import { serviceLabel } from '../containers/workload.ts'

interface ChangeLine {
  key: string
  title: string
  name: string
  text: string
}

interface ChangeGroup {
  names: string[]
  note: string
  lines: ChangeLine[]
}

const settingTitles = new Map([
  ['branch', 'Branch'],
  ['build_argument', 'Build argument'],
  ['builder', 'Builder'],
  ['command', 'Command'],
  ['context', 'Build folder'],
  ['cpu', 'CPU limit'],
  ['dependency', 'Needs'],
  ['dockerfile', 'Dockerfile'],
  ['entrypoint', 'Entrypoint'],
  ['healthcheck', 'Health check'],
  ['image', 'Image'],
  ['job_timeout', 'Job timeout'],
  ['label', 'Label'],
  ['logging', 'Logging'],
  ['machine', 'Machine'],
  ['memory', 'Memory limit'],
  ['mode', 'Type'],
  ['network', 'Network'],
  ['port', 'Port'],
  ['processes', 'Process limit'],
  ['repository', 'Repository'],
  ['restart', 'Restart policy'],
  ['security', 'Security options'],
  ['variable', 'Variable'],
  ['volume', 'Volume'],
  ['workflow', 'Workflow'],
])
const machineSettings = new Set(['machine', 'builder'])

const jobMode = 'job'
const namesShown = 3

export function changeGroups(
  changes: ConfigChange[],
  project: Project,
  agents: Agent[],
  containers: Container[],
) {
  const running = containers.filter(
    (container) =>
      container.project === project.name && container.state === 'running',
  )
  const found = new Map<string, ChangeGroup>()
  for (const change of changes) {
    const service = change.service || ''
    const group = found.get(service) || {
      names: [service ? serviceLabel(service, project) : 'Project'],
      note: '',
      lines: [],
    }
    found.set(service, group)
    if (change.setting === 'service') {
      group.note = serviceChange(change, project, running)
    } else {
      group.lines.push(changeLine(change, project, agents, running))
    }
  }
  return mergeGroups(found)
}

export function groupTitle(names: string[]) {
  const hidden = names.length - namesShown
  return hidden > 1
    ? names.slice(0, namesShown).join(', ') + ' and ' + hidden + ' more'
    : names.join(', ')
}

export function deployNote(project: Project, state?: ConfigState) {
  const defined = services(project)
  if (project.workflow === 'build_only') {
    return 'New commits are built too.'
  }
  if (state === 'undeployed') {
    return ''
  }
  const notes = []
  if (buildsImages(project)) {
    notes.push('New commits are built and deployed too.')
  }
  if (defined.some((service) => service.mode !== jobMode)) {
    notes.push('Healthy services without changes keep running.')
  }
  if (defined.some((service) => service.mode === jobMode)) {
    notes.push('Jobs run again.')
  }
  return notes.join(' ')
}

export function buildsImages(project: Project) {
  return (
    project.workflow !== 'deploy_only' &&
    services(project).some((service) => !service.image)
  )
}

function mergeGroups(found: Map<string, ChangeGroup>) {
  const merged = new Map<string, ChangeGroup>()
  for (const [service, group] of found) {
    const same = JSON.stringify([service === '', group.note, group.lines])
    const existing = merged.get(same)
    if (existing) {
      existing.names.push(...group.names)
    } else {
      merged.set(same, group)
    }
  }
  return [...merged.values()]
}

function serviceChange(
  change: ConfigChange,
  project: Project,
  running: Container[],
) {
  if (change.kind === 'added') {
    return 'new'
  }
  const stays = running.some(
    (container) => (container.service || project.name) === change.service,
  )
  return stays ? 'removed, but still running' : 'removed'
}

function changeLine(
  change: ConfigChange,
  project: Project,
  agents: Agent[],
  running: Container[],
): ChangeLine {
  const { setting, name = '' } = change
  return {
    key: setting + '/' + name,
    title: settingTitles.get(setting) || 'Other settings',
    name: settingName(setting, name, project, agents),
    text: changeText(change, agents, running),
  }
}

function settingName(
  setting: string,
  name: string,
  project: Project,
  agents: Agent[],
) {
  if (machineSettings.has(setting)) {
    return agentName(name, agents)
  }
  return setting === 'dependency' ? serviceLabel(name, project) : name
}

function changeText(
  change: ConfigChange,
  agents: Agent[],
  running: Container[],
) {
  const { setting, name, kind } = change
  const before = settingValue(setting, change.before, agents)
  const after = settingValue(setting, change.after, agents)
  if (kind === 'edited') {
    return before || after
      ? (before || 'default') + ' → ' + (after || 'default')
      : 'changed'
  }
  if (kind === 'added') {
    return !name && after ? 'set to ' + after : 'added'
  }
  const stays =
    setting === 'machine' &&
    running.some((container) => container.agent_id === name)
  return stays ? 'removed, but its containers keep running' : 'removed'
}

function settingValue(setting: string, value = '', agents: Agent[]) {
  if (!value) {
    return ''
  }
  if (setting === 'memory') {
    return bytes(Number(value))
  }
  return machineSettings.has(setting) ? agentName(value, agents) : value
}
