import { Hammer } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { Agent, Project, Snapshot } from '@/shared/types'
import { segment } from '@/shared/api'
import { EmptyState, Panel } from '@/shared/ui'
import { count } from '@/shared/utils'

import { machineMap } from '../overview/machine-map'
import { MachineProjects } from '../overview/MachineProjects'

export function AgentOverview({
  agent,
  snapshot,
}: {
  agent: Agent
  snapshot: Snapshot
}) {
  const machine = machineMap(snapshot).find(
    (candidate) => candidate.agent?.id === agent.id,
  )
  const projects = (machine?.projects || []).filter(
    (entry) =>
      entry.workloads.length > 0 || entry.project.runners?.includes(agent.id),
  )
  const others = machine?.otherContainers || 0
  const built = snapshot.projects.filter(
    (project) => project.builder === agent.id,
  )
  const environments = new Set(snapshot.projects.map((project) => project.env))
  return (
    <>
      {projects.length > 0 && (
        <section className="machine" aria-label="Projects on this machine">
          <div className="machine-heading">
            <h2>Projects here</h2>
            {others > 0 && (
              <Link to="?tab=Containers">
                {count(others, 'other container')}
              </Link>
            )}
          </div>
          <MachineProjects
            projects={projects}
            showEnvironment={environments.size > 1}
          />
        </section>
      )}
      {built.length > 0 && <BuiltProjects projects={built} />}
      {!projects.length && !built.length && (
        <Panel>
          <EmptyState
            title="No projects use this machine yet"
            detail="Choose it as a builder or a runner in a project’s configuration."
          />
        </Panel>
      )}
    </>
  )
}

function BuiltProjects({ projects }: { projects: Project[] }) {
  return (
    <Panel title="Builds images for" icon={Hammer}>
      <ul className="link-list">
        {projects.map((project) => (
          <li key={project.name}>
            <Link className="tag" to={'/projects/' + segment(project.name)}>
              {project.name}
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
