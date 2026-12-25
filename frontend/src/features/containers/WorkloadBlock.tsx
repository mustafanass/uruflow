import { bytes } from '@/shared/utils'
import { isPressure } from '@/shared/utils/status'

import { blockTone, type Workload, workloadNote } from './workload'

export function WorkloadBlock({ workload }: { workload: Workload }) {
  const share = workload.memoryShare
  const tone = blockTone(workload)
  const usage =
    share === null ? '' : ', ' + bytes(workload.container?.memory_usage)
  return (
    <span
      className={'workload-block tone-' + tone}
      title={
        workload.service +
        ': ' +
        (workloadNote(workload) || workload.state) +
        usage
      }
      aria-hidden="true"
    >
      {tone === 'good' && share !== null && (
        <i
          className={isPressure(share) ? 'pressure' : ''}
          style={{ height: share + '%' }}
        />
      )}
    </span>
  )
}

export function WorkloadBlocks({
  workloads,
  dense = false,
}: {
  workloads: Workload[]
  dense?: boolean
}) {
  return (
    <span className={'workload-blocks' + (dense ? ' is-dense' : '')}>
      {workloads.map((workload) => (
        <WorkloadBlock key={workload.key} workload={workload} />
      ))}
    </span>
  )
}
