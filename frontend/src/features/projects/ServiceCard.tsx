import type { ReactNode } from 'react'

import { ScrollText } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { Project } from '@/shared/types'
import { bytes, count } from '@/shared/utils'

import { containerPath } from '../containers/container-path'
import { failureDetail, isFailing } from '../containers/workload'
import { WorkloadBlocks } from '../containers/WorkloadBlock'
import { WorkloadTime } from '../containers/WorkloadTime'
import { type ProjectService, serviceNote } from './project-service'
import { projectUsage } from './project-summary'
import { ServiceKind } from './ServiceKind'
import { ServiceName } from './ServiceName'
import { ServiceReason } from './ServiceReason'

export function ServiceCard({
  service,
  project,
  projectState,
  selected,
  onSelect,
  children,
}: {
  service: ProjectService
  project: Project
  projectState: string
  selected: boolean
  onSelect: (name: string) => void
  children: ReactNode
}) {
  const { workloads, name, label } = service
  const failing = workloads.find(isFailing)
  const note = serviceNote(service, projectState)
  const usage = failing ? null : projectUsage(workloads)
  const container = selected ? undefined : failing?.container
  return (
    <article
      className={
        'service-card' +
        (note ? ' tone-' + note.tone : '') +
        (selected ? ' is-selected' : '')
      }
    >
      <button
        id={'service/' + name}
        className={container ? 'has-action' : undefined}
        aria-expanded={selected}
        onClick={() => onSelect(name)}
      >
        <WorkloadBlocks workloads={workloads} dense={workloads.length > 1} />
        <ServiceName service={service} />
        <ServiceKind service={service} project={project} />
        <span
          className={'service-card-state' + (note ? ' tone-' + note.tone : '')}
        >
          <ServiceState service={service} note={note?.text || ''} />
        </span>
        {usage && (
          <>
            <span className="service-card-cpu">
              {usage.cpu.toFixed(1)}% CPU
            </span>
            <span className="service-card-memory">{bytes(usage.memory)}</span>
          </>
        )}
        {failing && !selected && (
          <ServiceReason state={failing.state} text={failureDetail(failing)} />
        )}
      </button>
      {container && (
        <Link
          className="button small"
          to={containerPath(container) + '?tab=Logs'}
          aria-label={label + ' logs'}
        >
          <ScrollText size={14} />
          Logs
        </Link>
      )}
      {children}
    </article>
  )
}

function ServiceState({
  service: { workloads },
  note,
}: {
  service: ProjectService
  note: string
}) {
  if (workloads.length > 1) {
    return note || count(workloads.length, 'container') + ' up'
  }
  const [workload] = workloads
  if (!workload?.container) {
    return note
  }
  return (
    <>
      {note && note + ' '}
      <span>
        <WorkloadTime workload={workload} container={workload.container} />
      </span>
    </>
  )
}
