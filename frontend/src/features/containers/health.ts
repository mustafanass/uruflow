import type {
  CheckFailure,
  CheckHistory,
  CheckSlot,
  Release,
  Service,
  ServiceCheck,
} from '@/shared/types'

import { duration } from '../../shared/utils/format.ts'
import type { Workload } from './workload.ts'

export type HealthRange = 'day' | 'month'

export const rangeLabels: Record<HealthRange, string> = {
  day: '24 hours',
  month: '30 days',
}

const releaseWindow = 3_600_000
const slotTimes: Record<HealthRange, Intl.DateTimeFormatOptions> = {
  day: { hour: '2-digit', minute: '2-digit' },
  month: { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
}

export function isChecked(service: Service | undefined) {
  return (
    !!service?.healthcheck &&
    service.healthcheck.type !== 'running' &&
    service.mode !== 'job'
  )
}

export function failingCheck({ state, check }: Workload) {
  return state === 'unhealthy' && check?.status === 'down' ? check : undefined
}

export function timeAfterRelease(
  check: ServiceCheck,
  release: Release | undefined,
) {
  if (!release?.ended_at) {
    return 0
  }
  const elapsed = Date.parse(check.since) - Date.parse(release.ended_at)
  return elapsed > 0 && elapsed <= releaseWindow ? elapsed : 0
}

export function releaseGap(workload: Workload, release: Release | undefined) {
  const check = failingCheck(workload)
  return check ? timeAfterRelease(check, release) : 0
}

export function healthSummary({ slots }: CheckHistory) {
  let passed = 0
  let failed = 0
  let slowest = 0
  let timed = 0
  let answers = 0
  for (const slot of slots) {
    passed += slot.passed
    failed += slot.failed
    slowest = Math.max(slowest, slot.slowest_ms)
    if (slot.average_ms) {
      timed += slot.passed
      answers += slot.average_ms * slot.passed
    }
  }
  return {
    checks: passed + failed,
    passed: passedShare(passed, failed),
    average: timed ? Math.round(answers / timed) : 0,
    slowest,
  }
}

function passedShare(passed: number, failed: number) {
  if (!failed) {
    return '100%'
  }
  const share = (passed / (passed + failed)) * 100
  return (Math.floor(share * 100) / 100).toFixed(2) + '%'
}

export function slotText(slot: CheckSlot, seconds: number, range: HealthRange) {
  const start = Date.parse(slot.start)
  const period = [start, start + seconds * 1000]
    .map((at) => new Date(at).toLocaleString(undefined, slotTimes[range]))
    .join(' to ')
  if (!slot.passed && !slot.failed) {
    return period + ': no checks'
  }
  const results = [
    slot.passed && slot.passed + ' passed',
    slot.failed && slot.failed + ' failed',
    slot.average_ms && slot.average_ms + ' ms',
  ]
  return period + ': ' + results.filter(Boolean).join(', ')
}

export function failureLength({ from, until, checks }: CheckFailure) {
  return checks === 1
    ? '1 check'
    : 'for ' + duration(Date.parse(until) - Date.parse(from))
}

export function failedShare({ passed, failed }: CheckSlot) {
  return failed ? Math.max(20, (failed / (passed + failed)) * 100) : 0
}
