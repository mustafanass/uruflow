import { bytes } from '@/shared/utils'

import { WorkloadBlocks } from '../containers/WorkloadBlock'
import { type ProjectService, serviceNote } from './project-service'
import { projectUsage } from './project-summary'
import { ServiceName } from './ServiceName'

export function ServiceTile({
  service,
  projectState,
  selected,
  onSelect,
}: {
  service: ProjectService
  projectState: string
  selected: boolean
  onSelect: (name: string) => void
}) {
  const { workloads, name } = service
  const note = serviceNote(service, projectState)
  const usage = projectUsage(workloads)
  return (
    <button
      id={'service/' + name}
      className={
        'service-tile' +
        (note ? ' tone-' + note.tone : '') +
        (selected ? ' is-selected' : '')
      }
      aria-expanded={selected}
      onClick={() => onSelect(name)}
    >
      <WorkloadBlocks workloads={workloads} dense={workloads.length > 1} />
      <span>
        <ServiceName service={service} />
        {note && <span className={'tone-' + note.tone}>{note.text}</span>}
        {!note && usage && (
          <span>
            <span>{usage.cpu.toFixed(1)}% CPU</span>
            <span>{bytes(usage.memory)}</span>
          </span>
        )}
      </span>
    </button>
  )
}
