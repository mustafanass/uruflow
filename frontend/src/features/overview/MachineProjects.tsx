import { Fragment } from 'react'

import type { MachineProject } from './machine-map'
import { ProjectTile } from './ProjectTile'
import { ProjectTree } from './ProjectTree'
import { useOpenProject } from './useOpenProject'

export function MachineProjects({
  projects,
  showEnvironment,
}: {
  projects: MachineProject[]
  showEnvironment: boolean
}) {
  const { openKey, toggle } = useOpenProject()
  return (
    <div className="machine-projects">
      {projects.map((entry) => {
        const open = entry.key === openKey
        const tileID = 'project-tile-' + entry.key
        const treeID = 'project-tree-' + entry.key
        return (
          <Fragment key={entry.key}>
            <ProjectTile
              entry={entry}
              showEnvironment={showEnvironment}
              open={open}
              id={tileID}
              panel={treeID}
              toggle={() => toggle(entry.key)}
            />
            {open && (
              <ProjectTree
                entry={entry}
                id={treeID}
                tileID={tileID}
                close={() => toggle(entry.key)}
              />
            )}
          </Fragment>
        )
      })}
    </div>
  )
}
