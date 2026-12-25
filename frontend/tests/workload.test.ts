import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  blockTone,
  compareWorkloads,
  containerWorkload,
  cpuShare,
  failureReason,
  isFailing,
  serviceLabel,
  workloadNote,
  workloadStatement,
} from '../src/features/containers/workload.ts'
import type { Snapshot } from '../src/shared/types/observation.ts'
import type { Project } from '../src/shared/types/project.ts'
import type { Agent, Container } from '../src/shared/types/runtime.ts'

const now = new Date().toISOString()
const shop = {
  name: 'shop-prod',
  env: 'prod',
  runners: ['runner'],
  services: [{ name: 'shop-api' }, { name: 'shop-worker' }],
} as unknown as Project
const snapshot = {
  agents: [
    { id: 'runner', status: 'online', metrics: { metrics_sec: 10 } },
    { id: 'other', status: 'online', metrics: { metrics_sec: 10 } },
    { id: 'lost', status: 'offline' },
  ],
  projects: [shop],
  checks: [],
} as unknown as Snapshot

function workload(values: Partial<Container> = {}) {
  const container = {
    id: 'id',
    agent_id: 'runner',
    name: 'uruflow-shop-prod-api',
    project: 'shop-prod',
    service: 'shop-api',
    state: 'running',
    health: 'healthy',
    observed_at: now,
    stats_available: true,
    memory_usage: 100,
    memory_limit: 400,
    ...values,
  } as Container
  return containerWorkload(container, snapshot)
}

test('containers that need help lead, then lost ones, then the rest by project', () => {
  const rows = [
    workload({ service: 'shop-worker' }),
    workload(),
    workload({ project: '', service: '', name: 'agent' }),
    workload({ agent_id: 'lost', name: 'lost' }),
    workload({ state: 'restarting', name: 'restarting' }),
    workload({ state: 'exited', name: 'exited' }),
  ]
  rows.sort(compareWorkloads)
  assert.deepEqual(
    rows.map((row) => [row.state, row.service]),
    [
      ['exited', 'shop-api'],
      ['restarting', 'shop-api'],
      ['unknown', 'shop-api'],
      ['healthy', 'agent'],
      ['healthy', 'shop-api'],
      ['healthy', 'shop-worker'],
    ],
  )
})

test('only containers of the saved configuration count as configured', () => {
  assert.equal(workload().configured, true)
  assert.equal(workload({ service: 'removed' }).configured, false)
  assert.equal(workload({ agent_id: 'other' }).configured, false)
  assert.equal(workload({ project: 'deleted' }).configured, false)
  assert.equal(workload({ project: '', service: '' }).configured, true)
})

test('usage is shown only while the machine reports it', () => {
  assert.equal(workload().memoryShare, 25)
  assert.equal(workload({ memory_limit: 0 }).memoryShare, null)
  assert.equal(workload({ memory_limit: 0 }).measured, true)
  assert.equal(workload({ stats_available: false }).measured, false)
  assert.equal(workload({ agent_id: 'lost' }).measured, false)
})

test('processor use is measured against every core of the machine', () => {
  const agent = { metrics: { cpu_cores: 4 } } as Agent
  const container = { cpu_percent: 100 } as Container
  assert.equal(cpuShare(container, agent), 25)
  assert.equal(cpuShare({ ...container, cpu_percent: 900 }, agent), 100)
  assert.equal(cpuShare(container, undefined), null)
})

test('a stopped container says how it ended and why', () => {
  const ended = (details: Partial<Container['details']>) => {
    const value = workload({
      state: 'exited',
      health: 'none',
      details: { exit_code: 0, oom_killed: false, ...details },
    })
    return [workloadStatement(value), failureReason(value)]
  }
  assert.deepEqual(ended({ exit_code: 137 }), [
    'Stopped with exit code 137',
    'It was killed',
  ])
  assert.deepEqual(ended({ exit_code: 137, oom_killed: true }), [
    'Stopped, out of memory',
    '',
  ])
  assert.deepEqual(ended({ exit_code: 1, error: 'port is in use\nretry' }), [
    'Stopped with exit code 1',
    'port is in use',
  ])
  assert.deepEqual(ended({ exit_code: 42 }), ['Stopped with exit code 42', ''])
  const intended = workload({ state: 'stopped' })
  assert.equal(isFailing(intended), false)
  assert.equal(workloadNote(intended), 'Stopped')
  const unexplained = workload({ state: 'exited', details: undefined })
  assert.equal(workloadStatement(unexplained), 'Stopped')
  assert.equal(failureReason(unexplained), '')
})

test('running containers explain a failing check without an exit code', () => {
  const unhealthy = workload({
    health: 'unhealthy',
    details: {
      exit_code: 0,
      oom_killed: false,
      probes: [{ end: now, exit_code: 1, output: 'connection refused' }],
    },
  })
  assert.equal(
    workloadStatement(unhealthy),
    'Running, but its health check fails',
  )
  assert.equal(failureReason(unhealthy), 'connection refused')
  const silent = workload({
    health: 'unhealthy',
    details: { exit_code: 0, oom_killed: false },
  })
  assert.equal(failureReason(silent), '')
  assert.equal(workloadStatement(workload({ state: 'paused' })), 'Paused')
  assert.equal(
    workloadStatement(workload({ state: 'restarting', restart_count: 1 })),
    'Restarting, 1 time so far',
  )
  assert.equal(workloadNote(workload()), '')
})

test('a service keeps the part of its name that its project does not say', () => {
  assert.equal(serviceLabel('shop-api', shop), 'api')
  assert.equal(serviceLabel('gateway', shop), 'gateway')
  assert.equal(serviceLabel('shop-prod', shop), 'shop')
})

test('a finished job has its own block, apart from running and broken ones', () => {
  assert.equal(blockTone(workload()), 'good')
  assert.equal(blockTone({ ...workload(), state: 'completed' }), 'done')
  assert.equal(blockTone({ ...workload(), state: 'exited' }), 'bad')
  assert.equal(blockTone({ ...workload(), state: 'stopped' }), 'neutral')
  assert.equal(blockTone({ ...workload(), state: 'restarting' }), 'warn')
})
