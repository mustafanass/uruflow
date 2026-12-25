import { Badge } from '@/shared/ui'

import { blockTone, type Workload, workloadNote } from './workload'

export function WorkloadBadge({ workload }: { workload: Workload }) {
  return (
    <Badge
      value={workload.state}
      label={workloadNote(workload)}
      tone={blockTone(workload)}
    />
  )
}
