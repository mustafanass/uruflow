import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  failedShare,
  failingCheck,
  failureLength,
  healthSummary,
  isChecked,
  slotText,
  releaseGap,
  timeAfterRelease,
} from '../src/features/containers/health.ts'
import {
  containerWorkload,
  failureReason,
} from '../src/features/containers/workload.ts'
import type {
  CheckHistory,
  CheckSlot,
  ServiceCheck,
} from '../src/shared/types/health.ts'
import type { Snapshot } from '../src/shared/types/observation.ts'
import type { Service } from '../src/shared/types/project.ts'
import type { Release } from '../src/shared/types/release.ts'
import type { Container } from '../src/shared/types/runtime.ts'

const now = new Date().toISOString()

function check(values: Partial<ServiceCheck> = {}): ServiceCheck {
  return {
    agent_id: 'runner',
    project: 'shop-prod',
    service: 'shop-api',
    status: 'up',
    since: now,
    outcome: 'passed',
    checked_at: now,
    latency_ms: 12,
    ...values,
  }
}

function workload(checks: ServiceCheck[], values: Partial<Container> = {}) {
  const snapshot = {
    agents: [{ id: 'runner', status: 'online', metrics: { metrics_sec: 10 } }],
    projects: [{ name: 'shop-prod', services: [{ name: 'shop-api' }] }],
    checks,
  } as unknown as Snapshot
  const container = {
    id: 'id',
    agent_id: 'runner',
    name: 'uruflow-shop-prod-shop-api',
    project: 'shop-prod',
    service: 'shop-api',
    state: 'running',
    health: 'healthy',
    observed_at: now,
    ...values,
  } as Container
  return containerWorkload(container, snapshot)
}

function slot(values: Partial<CheckSlot> = {}): CheckSlot {
  return {
    start: '2026-12-01T10:00:00Z',
    passed: 0,
    failed: 0,
    average_ms: 0,
    slowest_ms: 0,
    ...values,
  }
}

function history(slots: CheckSlot[]): CheckHistory {
  return { slot_seconds: 1800, slots, failures: [] }
}

test('a container finds the check of its own service on its own machine', () => {
  const others = [
    check({ agent_id: 'other', latency_ms: 1 }),
    check({ project: 'other', latency_ms: 2 }),
    check({ service: 'shop-worker', latency_ms: 3 }),
  ]
  assert.equal(workload(others).check, undefined)
  assert.equal(workload([...others, check()]).check?.latency_ms, 12)
})

test('only services that can be tested have a health history', () => {
  const service = (values: Partial<Service>) =>
    ({ name: 'shop-api', ...values }) as Service
  assert.equal(isChecked(undefined), false)
  assert.equal(isChecked(service({})), false)
  assert.equal(isChecked(service({ healthcheck: { type: 'running' } })), false)
  assert.equal(
    isChecked(service({ mode: 'job', healthcheck: { type: 'tcp' } })),
    false,
  )
  assert.equal(isChecked(service({ healthcheck: { type: 'http' } })), true)
})

test('a failing check explains the failure before the output of Docker', () => {
  const error = 'Answered with HTTP status 503'
  const failing = workload(
    [check({ status: 'down', outcome: 'failed', error })],
    { health: 'unhealthy' },
  )
  assert.equal(failingCheck(failing)?.error, error)
  assert.equal(failureReason(failing), error)
  assert.equal(failingCheck(workload([check()])), undefined)
})

test('a failure is linked to a release only within the first hour', () => {
  const release = { ended_at: '2026-12-01T10:00:00Z' } as Release
  const since = (value: string) => check({ since: value })
  assert.equal(
    timeAfterRelease(since('2026-12-01T10:04:00Z'), release),
    240_000,
  )
  assert.equal(timeAfterRelease(since('2026-12-01T09:59:00Z'), release), 0)
  assert.equal(timeAfterRelease(since('2026-12-01T11:00:01Z'), release), 0)
  assert.equal(timeAfterRelease(since('2026-12-01T10:04:00Z'), undefined), 0)
  assert.equal(
    timeAfterRelease(since('2026-12-01T10:04:00Z'), {} as Release),
    0,
  )
  const down = check({ status: 'down', since: '2026-12-01T10:04:00Z' })
  const failing = workload([down], { health: 'unhealthy' })
  assert.equal(releaseGap(failing, release), 240_000)
  assert.equal(releaseGap(workload([check()]), release), 0)
})

test('health adds up every slot and never rounds a failure away', () => {
  const summary = healthSummary(
    history([
      slot(),
      slot({ passed: 30, average_ms: 10, slowest_ms: 40 }),
      slot({ passed: 10, failed: 0, average_ms: 30, slowest_ms: 35 }),
    ]),
  )
  assert.deepEqual(summary, {
    checks: 40,
    passed: '100%',
    average: 15,
    slowest: 40,
  })
  const failures = healthSummary(history([slot({ passed: 99_999, failed: 1 })]))
  assert.equal(failures.passed, '99.99%')
  assert.equal(healthSummary(history([slot({ failed: 3 })])).passed, '0.00%')
})

test('a period says what its checks found', () => {
  assert.match(slotText(slot(), 1800, 'day'), /: no checks$/)
  assert.match(
    slotText(slot({ passed: 28, failed: 2, average_ms: 9 }), 1800, 'day'),
    /: 28 passed, 2 failed, 9 ms$/,
  )
  assert.match(slotText(slot({ failed: 30 }), 1800, 'month'), /: 30 failed$/)
})

test('a failure tells how long it lasted', () => {
  const failure = {
    from: '2026-12-01T10:00:00Z',
    until: '2026-12-01T10:06:00Z',
    checks: 7,
    error: '',
  }
  assert.equal(failureLength(failure), 'for 6m 0s')
  assert.equal(failureLength({ ...failure, checks: 1 }), '1 check')
})

test('one failure among many stays visible in its block', () => {
  assert.equal(failedShare(slot({ passed: 30 })), 0)
  assert.equal(failedShare(slot({ passed: 1439, failed: 1 })), 20)
  assert.equal(failedShare(slot({ passed: 10, failed: 30 })), 75)
  assert.equal(failedShare(slot({ failed: 30 })), 100)
})
