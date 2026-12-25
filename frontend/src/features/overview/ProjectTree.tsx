import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import { useEscape } from '@/shared/hooks/useEscape'

import { DeployProject } from '../projects/DeployProject'
import {
  awaitsDeploy,
  groupWorkloads,
  isDeploying,
  projectStatement,
} from '../projects/project-summary'
import type { MachineProject } from './machine-map'
import { ServiceRow } from './ServiceRow'

const shownServices = 18
const singleBranchServices = 8

export function ProjectTree({
  entry,
  id,
  tileID,
  close,
}: {
  entry: MachineProject
  id: string
  tileID: string
  close: () => void
}) {
  const { canOperate } = useWorkspace()
  const [deploying, setDeploying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const tree = useRef<HTMLElement>(null)

  const { project } = entry
  const { failing, steady } = groupWorkloads(entry)
  const statement = projectStatement(entry)
  const workloads = [...failing, ...steady]
  const limit = Math.max(shownServices, failing.length)
  const visible = expanded ? workloads : workloads.slice(0, limit)
  const branchSize =
    visible.length > singleBranchServices
      ? Math.ceil(visible.length / 2)
      : visible.length
  const branches = [visible.slice(0, branchSize), visible.slice(branchSize)]
  const canDeploy =
    canOperate && awaitsDeploy(entry.config) && !isDeploying(entry.state)

  useEffect(() => {
    tree.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  useEscape(true, () => {
    if (tree.current?.contains(document.activeElement)) {
      document.getElementById(tileID)?.focus()
    }
    close()
  })

  return (
    <section
      className="project-tree"
      id={id}
      ref={tree}
      aria-label={project.name + ' services'}
    >
      <div className="project-tree-root">
        <h3>{project.name}</h3>
        <p className={'tone-' + statement.tone}>{statement.text}</p>
        {canDeploy && (
          <button
            className="button small primary"
            onClick={() => setDeploying(true)}
          >
            {entry.config === 'changed' ? 'Deploy changes' : 'Deploy'}
          </button>
        )}
        <Link className="text-button" to={'/projects/' + segment(project.name)}>
          Open project
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="project-tree-branches">
        {branches.map(
          (branch, position) =>
            branch.length > 0 && (
              <ul key={position}>
                {branch.map((workload) => (
                  <li key={workload.key}>
                    <ServiceRow workload={workload} project={project} />
                  </li>
                ))}
              </ul>
            ),
        )}
        {workloads.length > limit && (
          <button
            className="text-button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? 'Show fewer' : `Show ${workloads.length - limit} more`}
          </button>
        )}
      </div>
      {deploying && (
        <DeployProject project={project} onClose={() => setDeploying(false)} />
      )}
    </section>
  )
}
