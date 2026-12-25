import { Fragment } from 'react'

import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Project, Snapshot } from '@/shared/types'
import { agentName, count } from '@/shared/utils'

const namedMachines = 3

export function ProjectPlacement({
  project,
  snapshot,
}: {
  project: Project
  snapshot: Snapshot
}) {
  const machines =
    project.workflow === 'build_only' ? [] : project.runners || []
  return (
    <>
      {machines.length > 0 && 'Runs on '}
      {machines.length > namedMachines
        ? count(machines.length, 'machine')
        : machines.map((id, position) => (
            <Fragment key={id}>
              {position > 0 && ', '}
              <Machine id={id} snapshot={snapshot} />
            </Fragment>
          ))}
      {project.builder && (
        <>
          {machines.length ? '. Built on ' : 'Built on '}
          <Machine id={project.builder} snapshot={snapshot} />
        </>
      )}
    </>
  )
}

function Machine({ id, snapshot }: { id: string; snapshot: Snapshot }) {
  return (
    <Link to={'/agents/' + segment(id)}>{agentName(id, snapshot.agents)}</Link>
  )
}
