import { count } from '@/shared/utils'

import { isReady, projectLabel } from '../containers/workload'
import { WorkloadBlocks } from '../containers/WorkloadBlock'
import { noteText } from '../projects/project-summary'
import { type MachineProject, tileNote } from './machine-map'

const roomyServices = 18

export function ProjectTile({
  entry,
  showEnvironment,
  open,
  id,
  panel,
  toggle,
}: {
  entry: MachineProject
  showEnvironment: boolean
  open: boolean
  id: string
  panel: string
  toggle: () => void
}) {
  const note = tileNote(entry)
  const ready = entry.workloads.filter(isReady).length
  const summary = [
    entry.project.name,
    note ? noteText(note) : 'Healthy',
    ready + ' of ' + count(entry.workloads.length, 'service') + ' ready',
  ]
  return (
    <button
      id={id}
      className={
        'project-tile' +
        (note ? ' tone-' + note.tone : '') +
        (open ? ' is-open' : '')
      }
      aria-label={summary.join(', ')}
      aria-expanded={open}
      aria-controls={open ? panel : undefined}
      onClick={toggle}
    >
      <span className="project-tile-name">
        <strong>{projectLabel(entry.project)}</strong>
        {showEnvironment && entry.project.env && (
          <small>{entry.project.env}</small>
        )}
      </span>
      <WorkloadBlocks
        workloads={entry.workloads}
        dense={entry.workloads.length > roomyServices}
      />
      {note && (
        <span className="project-tile-note">
          {note.subject && <span>{note.subject}</span>}
          <b>{note.text}</b>
        </span>
      )}
    </button>
  )
}
