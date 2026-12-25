import type { CheckHistory, CheckSlot } from '@/shared/types'

import {
  failedShare,
  type HealthRange,
  healthSummary,
  rangeLabels,
  slotText,
} from './health'

export function HealthStrip({
  history,
  range,
  onHover,
}: {
  history: CheckHistory
  range: HealthRange
  onHover?: (slot: CheckSlot | undefined) => void
}) {
  const { passed } = healthSummary(history)
  return (
    <div
      className="health-strip"
      role="img"
      aria-label={`Last ${rangeLabels[range]}: ${passed} of checks passed`}
      onMouseLeave={() => onHover?.(undefined)}
    >
      {history.slots.map((slot) => (
        <span
          key={slot.start}
          className={slot.passed || slot.failed ? '' : 'is-empty'}
          title={
            onHover ? undefined : slotText(slot, history.slot_seconds, range)
          }
          onMouseEnter={() => onHover?.(slot)}
        >
          {slot.failed > 0 && <i style={{ height: failedShare(slot) + '%' }} />}
        </span>
      ))}
    </div>
  )
}
