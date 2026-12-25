import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  compareProjects,
  healthNote,
  noteText,
  projectNote,
  projectReleases,
  projectShares,
  projectStatement,
  projectSummary,
  projectUsage,
} from '../src/features/projects/project-summary.ts'
import type { ConfigState, Snapshot } from '../src/shared/types/observation.ts'
import type { Project } from '../src/shared/types/project.ts'
import type { Release } from '../src/shared/types/release.ts'
import type { Agent, Container } from '../src/shared/types/runtime.ts'

const now = new Date().toISOString()

function container(agent: string, service: string, values = {}) {
  return {
    id: agent + '-' + service,
    agent_id: agent,
    project: 'shop-prod',
    service,
    state: 'running',
    health: 'healthy',
    observed_at: now,
    stats_available: true,
    cpu_percent: 1.5,
    memory_usage: 100,
    memory_limit: 400,
    ...values,
  } as Container
}

function fixture(
  containers: Container[],
  values: {
    state?: string
    config?: ConfigState
    services?: string[]
    expected?: string
    releases?: Partial<Release>[]
  } = {},
) {
  const services = values.services || ['shop-api', 'shop-worker']
  const project = {
    name: 'shop-prod',
    env: 'prod',
    runners: ['first', 'second'],
    services: services.map((name) => ({ name })),
  } as Project
  const placements = []
  for (const service of services) {
    for (const agent of project.runners) {
      placements.push({
        service,
        agent_id: agent,
        state: values.expected || 'missing',
      })
    }
  }
  const snapshot = {
    agents: [
      { id: 'first', status: 'online', metrics: { metrics_sec: 10 } },
      { id: 'second', status: 'online', metrics: { metrics_sec: 10 } },
    ],
    projects: [project],
    containers,
    releases: values.releases || [],
    empty_placements: { 'shop-prod': placements },
    project_states: { 'shop-prod': values.state || 'running' },
    config_states: { 'shop-prod': values.config || 'deployed' },
    checks: [],
  } as unknown as Snapshot
  return { project, snapshot, summary: projectSummary(project, snapshot) }
}

const everywhere = [
  container('first', 'shop-api'),
  container('second', 'shop-api'),
  container('first', 'shop-worker'),
  container('second', 'shop-worker'),
]

test('a project adds up its services on every machine', () => {
  const { summary } = fixture(everywhere)
  assert.equal(summary.workloads.length, 4)
  assert.deepEqual(projectUsage(summary.workloads), { cpu: 6, memory: 400 })
  assert.equal(healthNote(summary), null)
  assert.equal(projectStatement(summary).text, 'All 4 containers are running')
})

test('usage counts only measured containers and stays empty without any', () => {
  const partly = fixture([
    ...everywhere.slice(0, 3),
    container('second', 'shop-worker', { stats_available: false }),
  ])
  assert.deepEqual(projectUsage(partly.summary.workloads), {
    cpu: 4.5,
    memory: 300,
  })
  assert.equal(projectUsage(fixture([]).summary.workloads), null)
})

test('usage is shared over the machines the project runs on', () => {
  const { summary } = fixture(everywhere)
  const metrics = { cpu_cores: 2, memory_total: 1000 }
  const machines = [
    { id: 'first', metrics },
    { id: 'second', metrics },
    { id: 'unused', metrics },
  ] as Agent[]
  const usage = projectUsage(summary.workloads)
  assert.deepEqual(projectShares(usage, summary.workloads, machines), {
    cpu: 1.5,
    memory: 20,
  })
  assert.deepEqual(projectShares(null, [], machines), {
    cpu: null,
    memory: null,
  })
})

test('every project has one status, the most urgent first', () => {
  const broken = [
    container('first', 'shop-api', { state: 'dead' }),
    ...everywhere.slice(1),
  ]
  const status = (containers: Container[], values = {}) =>
    noteText(projectNote(fixture(containers, values).summary))
  assert.equal(status(everywhere), 'running')
  assert.equal(
    status(everywhere, { config: 'changed' }),
    'Changes not deployed',
  )
  assert.equal(
    status(broken, { config: 'changed', state: 'degraded' }),
    'api dead',
  )
})

test('a project whose jobs all ended is finished, not running', () => {
  const ended = {
    state: 'exited',
    health: 'none',
    details: { exit_code: 0, oom_killed: false },
  }
  const { project, snapshot } = fixture(
    [
      container('first', 'shop-api', ended),
      container('second', 'shop-api', ended),
    ],
    { services: ['shop-api'] },
  )
  project.services = [{ name: 'shop-api', mode: 'job' }]
  assert.deepEqual(projectNote(projectSummary(project, snapshot)), {
    text: 'finished',
    tone: 'good',
  })
})

test('a project stopped on purpose is not a problem', () => {
  const idle = everywhere.map((item) => ({ ...item, state: 'stopped' }))
  const { summary } = fixture(idle, { state: 'stopped' })
  assert.deepEqual(projectNote(summary), { text: 'Stopped', tone: 'neutral' })
  assert.equal(projectStatement(summary).text, 'Stopped')

  const started = fixture([everywhere[0], ...idle.slice(1)])
  assert.equal(healthNote(started.summary), null)
  assert.deepEqual(projectStatement(started.summary), {
    text: '1 container running, 3 stopped',
    tone: 'neutral',
  })
})

test('a failure on any machine is the health of the project', () => {
  const { summary } = fixture(
    [...everywhere.slice(1), container('first', 'shop-api', { state: 'dead' })],
    { state: 'degraded' },
  )
  assert.deepEqual(healthNote(summary), {
    subject: 'api',
    text: 'dead',
    tone: 'bad',
  })
  assert.equal(projectStatement(summary).text, '1 of 4 containers is down')
})

test('a saved service that was never deployed is a waiting change, not a problem', () => {
  const { summary } = fixture(everywhere, {
    config: 'changed',
    services: ['shop-api', 'shop-worker', 'shop-reports'],
    expected: 'undeployed',
  })
  assert.equal(summary.workloads.length, 6)
  assert.equal(healthNote(summary), null)
  assert.deepEqual(projectStatement(summary), {
    text: 'Running, with saved changes to deploy',
    tone: 'warn',
  })
})

test('a finished job stays done after its container is removed', () => {
  const { summary } = fixture([], {
    services: ['shop-migrate'],
    expected: 'completed',
  })
  assert.equal(summary.workloads.length, 2)
  assert.equal(projectNote(summary).text, 'finished')
})

test('a service the server says nothing about is not reported as running', () => {
  const { project, snapshot } = fixture([])
  snapshot.empty_placements = {}
  const summary = projectSummary(project, snapshot)
  assert.deepEqual(
    new Set(summary.workloads.map((workload) => workload.state)),
    new Set(['unknown']),
  )
  assert.equal(projectStatement(summary).text, 'Not reporting')
})

test('an old container beside its replacement still counts as a problem', () => {
  const { summary } = fixture(
    [
      ...everywhere,
      container('first', 'shop-api', { id: 'old', health: 'unhealthy' }),
    ],
    { state: 'degraded' },
  )
  assert.equal(summary.workloads.length, 5)
  assert.equal(healthNote(summary)?.text, 'unhealthy')
})

test('a project that only builds expects no containers', () => {
  const { project, snapshot } = fixture([])
  project.workflow = 'build_only'
  assert.equal(projectSummary(project, snapshot).workloads.length, 0)
})

test('releases tell the running one, the last attempt and the last success apart', () => {
  const releases: Partial<Release>[] = [
    { id: 'active', project: 'shop-prod', status: 'building' },
    { id: 'other', project: 'another', status: 'failed' },
    { id: 'failed', project: 'shop-prod', status: 'failed' },
    { id: 'live', project: 'shop-prod', status: 'succeeded' },
  ]
  const busy = fixture(everywhere, { releases })
  const found = projectReleases(busy.project, busy.snapshot)
  assert.equal(found.latest?.id, 'active')
  assert.equal(found.active?.id, 'active')
  assert.equal(found.deployed?.id, 'live')
  const idle = fixture(everywhere, { releases: releases.slice(1, 3) })
  const ended = projectReleases(idle.project, idle.snapshot)
  assert.equal(ended.latest?.id, 'failed')
  assert.equal(ended.active, undefined)
  assert.equal(ended.deployed, undefined)
})

test('projects are listed by problem, then waiting changes, then name', () => {
  const entry = (name: string, state: string, config: ConfigState) => ({
    ...fixture([]).summary,
    project: { name } as Project,
    state,
    config,
  })
  const rows = [
    entry('b', 'running', 'deployed'),
    entry('a', 'running', 'deployed'),
    entry('d', 'running', 'changed'),
    entry('e', 'degraded', 'deployed'),
  ]
  rows.sort(compareProjects)
  assert.deepEqual(
    rows.map((row) => row.project.name),
    ['e', 'd', 'a', 'b'],
  )
})
