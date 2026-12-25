import { Link } from 'react-router-dom'

import type { Project } from '@/shared/types'
import { bytes } from '@/shared/utils'
import { statusTone } from '@/shared/utils/status'

import { containerPath } from '../containers/container-path'
import {
  dependents,
  failureDetail,
  isFailing,
  serviceLabel,
  type Workload,
  workloadNote,
} from '../containers/workload'
import { WorkloadBlock } from '../containers/WorkloadBlock'

export function ServiceRow({
  workload,
  project,
}: {
  workload: Workload
  project: Project
}) {
  const { container, measured, service, state } = workload
  const failing = isFailing(workload)
  const note = [workloadNote(workload), failing && failureDetail(workload)]
    .filter(Boolean)
    .join(': ')
  const neededBy = failing ? dependents(service, project) : []
  const description = [
    service,
    note,
    neededBy.length ? 'Needed by ' + neededBy.join(', ') : '',
  ]
    .filter(Boolean)
    .join('\n')
  const content = (
    <>
      <WorkloadBlock workload={workload} />
      <strong>{serviceLabel(service, project)}</strong>
      {note && (
        <span className={failing ? 'tone-' + statusTone(state) : undefined}>
          {note}
        </span>
      )}
      {!note && container && measured && (
        <>
          <span className="service-row-usage">
            {container.cpu_percent.toFixed(1)}% CPU
          </span>
          <span className="service-row-usage">
            {bytes(container.memory_usage)}
          </span>
        </>
      )}
    </>
  )
  if (!container) {
    return (
      <div className="service-row" title={description}>
        {content}
      </div>
    )
  }
  return (
    <Link
      className="service-row"
      title={description}
      to={containerPath(container)}
    >
      {content}
    </Link>
  )
}
