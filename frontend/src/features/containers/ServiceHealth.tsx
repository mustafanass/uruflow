import { useState } from 'react'

import { CircleAlert, HeartPulse } from 'lucide-react'

import type { CheckHistory, CheckSlot, Container } from '@/shared/types'
import { Notice, Panel, Spinner } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'
import { time } from '@/shared/utils'

import {
  failureLength,
  type HealthRange,
  healthSummary,
  rangeLabels,
  slotText,
} from './health'
import { HealthStrip } from './HealthStrip'
import { useServiceHealth } from './useServiceHealth'

const ranges: HealthRange[] = ['day', 'month']

export function ServiceHealth({
  container,
  checkedAt,
}: {
  container: Container
  checkedAt: string | undefined
}) {
  const [range, setRange] = useState<HealthRange>('day')
  const { data, error } = useServiceHealth(container, range, checkedAt)
  return (
    <Panel
      title="Health"
      icon={HeartPulse}
      className="service-health"
      actions={
        <div className="segmented" role="group" aria-label="Health period">
          {ranges.map((value) => (
            <button
              key={value}
              className={value === range ? 'selected' : ''}
              aria-pressed={value === range}
              onClick={() => setRange(value)}
            >
              {rangeLabels[value]}
            </button>
          ))}
        </div>
      }
    >
      <div className="service-health-body">
        {error && (
          <Notice title="Health history is unavailable" tone="warn">
            <p>{error}</p>
          </Notice>
        )}
        {!data && !error && <Spinner />}
        {data && <History history={data} range={range} />}
      </div>
    </Panel>
  )
}

function History({
  history,
  range,
}: {
  history: CheckHistory
  range: HealthRange
}) {
  const { checks, passed, average, slowest } = healthSummary(history)
  if (!checks) {
    return (
      <p className="collection-note">
        No checks yet. They need agent 3.3.0 or later.
      </p>
    )
  }
  return (
    <>
      <dl className="health-figures">
        <Figure label="checks passed" value={passed} />
        {average > 0 && (
          <Figure label="average answer" value={average + ' ms'} />
        )}
        {slowest > 0 && (
          <Figure label="slowest answer" value={slowest + ' ms'} />
        )}
      </dl>
      <Timeline history={history} range={range} />
      <Failures history={history} />
    </>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dd>{value}</dd>
      <dt>{label}</dt>
    </div>
  )
}

function Timeline({
  history,
  range,
}: {
  history: CheckHistory
  range: HealthRange
}) {
  const [hovered, setHovered] = useState<CheckSlot>()
  return (
    <>
      <HealthStrip history={history} range={range} onHover={setHovered} />
      <div className="health-axis">
        <span>{rangeLabels[range]} ago</span>
        <span>{hovered && slotText(hovered, history.slot_seconds, range)}</span>
        <span>Now</span>
      </div>
    </>
  )
}

function Failures({ history: { failures } }: { history: CheckHistory }) {
  if (!failures.length) {
    return null
  }
  return (
    <section className="health-failures">
      <h3>Failures in the last 2 days</h3>
      <ul>
        {failures.map((failure) => (
          <li
            key={failure.from}
            title={time(failure.from) + ' to ' + time(failure.until)}
          >
            <CircleAlert size={15} aria-hidden="true" />
            <span>{failure.error || 'Its health check failed'}</span>
            <span>{failureLength(failure)}</span>
            <RelativeTime value={failure.until} />
          </li>
        ))}
      </ul>
    </section>
  )
}
