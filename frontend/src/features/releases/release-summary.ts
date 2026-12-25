import type { Agent, Release } from '@/shared/types'
import type { ReleaseTarget, ReleaseTrigger } from '@/shared/types/release'

import { agentName } from '../../shared/utils/agents.ts'
import { count, short } from '../../shared/utils/format.ts'

export type StepState = 'done' | 'running' | 'failed' | 'waiting' | 'skipped'

export interface ReleaseStep {
  title: string
  state: StepState
  name: string
  detail: string
  agentID?: string
}

interface ReleaseMachine {
  id: string
  name: string
  state: StepState
  message: string
  endedAt?: string
}

const finishedStatuses = new Set<Release['status']>([
  'succeeded',
  'failed',
  'skipped',
])
const triggers: Record<ReleaseTrigger, string> = {
  manual: 'manual',
  webhook: 'push',
  rollback: 'rollback',
}

export function isFinished(release: Release) {
  return finishedStatuses.has(release.status)
}

export function triggerText(release: Release) {
  return triggers[release.trigger] || release.trigger
}

export function shortCommit(commit: string) {
  return commit.slice(0, 7)
}

export function shortImage(image = '') {
  const [name, digest] = image.split('@sha256:')
  return digest ? name + '@' + digest.slice(0, 12) : name
}

export function releaseTitle({ commit, trigger, id }: Release) {
  const version = commit ? shortCommit(commit) : short(id)
  return (trigger === 'rollback' ? 'Rollback to ' : 'Release ') + version
}

export function releaseSource({ branch, commit, commits }: Release) {
  const built = new Set(Object.values(commits || {}))
  if (built.size > 1 || !commit) {
    return ''
  }
  return [branch, shortCommit(commit)].filter(Boolean).join(' ')
}

export function releaseText(release: Release) {
  switch (release.status) {
    case 'pending':
      return 'Waiting to start'
    case 'building':
      return 'Building'
    case 'releasing':
      return 'Deploying'
    case 'failed':
      return failureText(release)
    case 'skipped':
      return 'Skipped'
    case 'succeeded':
      return successText(release)
  }
}

export function releaseFailures(release: Release) {
  const reasons: string[] = []
  if (release.message) {
    reasons.push(release.message)
  }
  for (const target of release.targets || []) {
    if (
      target.status === 'failed' &&
      target.message &&
      !release.message?.includes(target.message)
    ) {
      reasons.push(targetName(target) + ': ' + target.message)
    }
  }
  return reasons
}

export function releaseSteps(release: Release, agents: Agent[]) {
  const steps: ReleaseStep[] = []
  if (release.commit || !reusesImages(release)) {
    steps.push(sourceStep(release))
  }
  steps.push(buildStep(release))
  if (!isBuildOnly(release)) {
    steps.push(deployStep(release, agents))
  }
  return steps
}

export function releaseMachines(
  release: Release,
  agents: Agent[],
): ReleaseMachine[] {
  const targets = release.targets || []
  if (targets.length) {
    return targets.map((target) => ({
      id: target.agent_id,
      name: targetName(target),
      state: targetState(target),
      message: target.message || '',
      endedAt: target.ended_at,
    }))
  }
  return (release.spec?.runners || []).map((id) => ({
    id,
    name: agentName(id, agents),
    state: untrackedState(release),
    message: '',
  }))
}

function sourceStep(release: Release): ReleaseStep {
  const commits = new Set(Object.values(release.commits || {}))
  return {
    title: 'Source',
    state: 'done',
    name: releaseSource(release) || count(commits.size || 1, 'commit'),
    detail: startedText(release),
  }
}

function startedText({ trigger }: Release) {
  switch (trigger) {
    case 'webhook':
      return 'Started by a push'
    case 'rollback':
      return 'An earlier version'
    case 'manual':
      return 'Started by hand'
  }
}

function buildStep(release: Release): ReleaseStep {
  if (reusesImages(release)) {
    return {
      title: 'Build',
      state: 'skipped',
      name: 'Saved images',
      detail: 'No build needed',
    }
  }
  const state = buildState(release)
  const images = Object.keys(release.images || {}).length || 1
  return {
    title: 'Build',
    state,
    name: release.builder_name || release.builder || 'Builder',
    detail: state === 'done' ? count(images, 'image') : '',
    agentID: release.builder,
  }
}

function buildState(release: Release): StepState {
  if (hasImages(release) && release.status !== 'building') {
    return 'done'
  }
  switch (release.status) {
    case 'building':
      return 'running'
    case 'failed':
      return 'failed'
    case 'pending':
      return 'waiting'
    case 'releasing':
    case 'succeeded':
      return 'done'
    case 'skipped':
      return 'skipped'
  }
}

function deployStep(release: Release, agents: Agent[]): ReleaseStep {
  const machines = releaseMachines(release, agents)
  const total = machines.length || release.runner_count || 1
  const done = machines.filter((machine) => machine.state === 'done').length
  const single = machines.length === 1 ? machines[0] : undefined
  return {
    title: 'Deploy',
    state: deployState(release, machines),
    name: single?.name || count(total, 'machine'),
    detail: machines.length > 1 ? `${done} of ${total} done` : '',
    agentID: single?.id,
  }
}

function deployState(release: Release, machines: ReleaseMachine[]): StepState {
  const states = new Set(machines.map((machine) => machine.state))
  if (states.has('failed')) {
    return 'failed'
  }
  if (release.status === 'releasing') {
    return 'running'
  }
  if (
    release.status === 'failed' &&
    (hasImages(release) || reusesImages(release))
  ) {
    return 'failed'
  }
  return untrackedState(release)
}

function untrackedState({ status }: Release): StepState {
  switch (status) {
    case 'succeeded':
      return 'done'
    case 'failed':
    case 'skipped':
      return 'skipped'
    case 'pending':
    case 'building':
    case 'releasing':
      return 'waiting'
  }
}

function targetState({ status }: ReleaseTarget): StepState {
  switch (status) {
    case 'succeeded':
      return 'done'
    case 'failed':
      return 'failed'
    case 'skipped':
      return 'skipped'
    case 'pending':
      return 'waiting'
    case 'building':
    case 'releasing':
      return 'running'
  }
}

function successText(release: Release) {
  if (isBuildOnly(release)) {
    return 'Built'
  }
  return release.trigger === 'rollback' ? 'Rolled back' : 'Deployed'
}

function failureText(release: Release) {
  if (isBuildOnly(release)) {
    return 'Build failed'
  }
  if (!reusesImages(release) && !hasImages(release)) {
    return 'Build failed'
  }
  const targets = release.targets || []
  const failed = targets.filter((target) => target.status === 'failed')
  return failed.length && targets.length > 1
    ? `Failed on ${failed.length} of ${targets.length} machines`
    : 'Deploy failed'
}

function isBuildOnly(release: Release) {
  return (
    workflowOf(release) === 'build_only' ||
    (!release.spec?.runners?.length &&
      !release.runner_count &&
      !release.targets?.length)
  )
}

function reusesImages(release: Release) {
  return release.trigger === 'rollback' || workflowOf(release) === 'deploy_only'
}

function workflowOf(release: Release) {
  return release.spec?.workflow || release.workflow
}

function hasImages(release: Release) {
  return !!release.image || Object.keys(release.images || {}).length > 0
}

function targetName(target: ReleaseTarget) {
  return target.agent_name || target.agent_id
}
