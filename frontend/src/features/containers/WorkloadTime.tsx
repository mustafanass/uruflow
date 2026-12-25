import type { Container } from '@/shared/types'
import { ElapsedTime, RelativeTime } from '@/shared/ui/RelativeTime'

import type { Workload } from './workload'

const stoppedStates = new Set(['stopped', 'exited', 'completed', 'dead'])

export function WorkloadTime({
  workload,
  container,
}: {
  workload: Workload
  container: Container
}) {
  const finished = container.details?.finished_at
  if (workload.state === 'unknown') {
    return (
      <>
        last seen <RelativeTime value={container.observed_at} />
      </>
    )
  }
  if (stoppedStates.has(workload.state)) {
    return isKnown(finished) ? <RelativeTime value={finished} /> : null
  }
  if (container.state !== 'running' || !isKnown(container.started_at)) {
    return null
  }
  return (
    <>
      up <ElapsedTime start={container.started_at} />
    </>
  )
}

export function isKnown(time: string | undefined) {
  return Date.parse(time || '') > 0
}
