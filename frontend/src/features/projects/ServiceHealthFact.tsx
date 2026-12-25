import { HeartPulse } from 'lucide-react'

import type { Container } from '@/shared/types'

import { healthSummary, rangeLabels } from '../containers/health'
import { HealthStrip } from '../containers/HealthStrip'
import { useServiceHealth } from '../containers/useServiceHealth'
import { Fact } from './Fact'

export function ServiceHealthFact({
  container,
  checkedAt,
}: {
  container: Container
  checkedAt: string | undefined
}) {
  const { data, error } = useServiceHealth(container, 'day', checkedAt)
  if (error) {
    return (
      <Fact title="Health" icon={HeartPulse}>
        <span>Its history is unavailable</span>
      </Fact>
    )
  }
  const summary = data && healthSummary(data)
  if (summary && !summary.checks) {
    return null
  }
  return (
    <Fact title="Health" icon={HeartPulse}>
      {data && summary && (
        <>
          <HealthStrip history={data} range="day" />
          <span>
            {summary.passed} <small>in {rangeLabels.day}</small>
          </span>
        </>
      )}
    </Fact>
  )
}
