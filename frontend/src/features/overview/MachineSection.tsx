import { Server } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import { count } from '@/shared/utils'

import { BuildingNote } from './BuildingNote'
import type { Machine } from './machine-map'
import { MachineProjects } from './MachineProjects'
import { MachineState } from './MachineState'
import { MachineUsage } from './MachineUsage'

export function MachineSection({
  machine,
  wide,
  showEnvironment,
}: {
  machine: Machine
  wide: boolean
  showEnvironment: boolean
}) {
  const { agent, projects, building, otherContainers } = machine
  const agentPath = agent ? '/agents/' + segment(agent.id) : ''
  return (
    <section
      className={wide ? 'machine is-wide' : 'machine'}
      aria-label={agent ? agent.name : 'Projects without a machine'}
    >
      <div className="machine-heading">
        <Server size={16} aria-hidden="true" />
        <h2>
          {agent ? <Link to={agentPath}>{agent.name}</Link> : 'No machine'}
        </h2>
        {agent && <MachineState agent={agent} />}
        <BuildingNote projects={building} />
        {otherContainers > 0 && (
          <Link to={agentPath + '?tab=Containers'}>
            {count(otherContainers, 'other container')}
          </Link>
        )}
        {agent && <MachineUsage agent={agent} />}
      </div>
      <MachineProjects projects={projects} showEnvironment={showEnvironment} />
    </section>
  )
}
