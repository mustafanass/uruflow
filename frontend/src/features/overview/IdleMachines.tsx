import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Agent } from '@/shared/types'

import { BuildingNote } from './BuildingNote'
import type { Machine } from './machine-map'
import { MachineState } from './MachineState'
import { MachineUsage } from './MachineUsage'

export function IdleMachines({
  title,
  machines,
}: {
  title: string
  machines: Machine[]
}) {
  if (!machines.length) {
    return null
  }
  return (
    <section className="machine" aria-label={title}>
      <div className="machine-heading">
        <h2>{title}</h2>
        {machines.length > 1 && <span>{machines.length}</span>}
      </div>
      <ul className="compact-grid idle-machines">
        {machines.map(
          (machine) =>
            machine.agent && (
              <li key={machine.agent.id}>
                <IdleMachine agent={machine.agent} machine={machine} />
              </li>
            ),
        )}
      </ul>
    </section>
  )
}

function IdleMachine({ agent, machine }: { agent: Agent; machine: Machine }) {
  return (
    <Link className="compact-cell" to={'/agents/' + segment(agent.id)}>
      <strong>{agent.name}</strong>
      <MachineState agent={agent} />
      <span className="compact-detail">
        <BuildingNote projects={machine.building} />
        <MachineUsage agent={agent} brief />
      </span>
    </Link>
  )
}
