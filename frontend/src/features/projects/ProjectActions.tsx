import { useState } from 'react'

import { Play, RotateCcw, Square } from 'lucide-react'

import { api, segment } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import type { Project, Release, Snapshot } from '@/shared/types'
import { agentName } from '@/shared/utils'

import { isFinished } from '../releases/release-summary'
import { DeployProject } from './DeployProject'
import { currentRelease } from './release-state'
import { RollbackProject } from './RollbackProject'

export function ProjectActions({
  project,
  snapshot,
}: {
  project: Project
  snapshot: Snapshot
}) {
  const { confirm, dirty } = useWorkspace()
  const path = '/api/projects/' + segment(project.name)
  const { data: history } = useLoad<Release[]>(path + '/releases')
  const [rolling, setRolling] = useState(false)
  const [deploying, setDeploying] = useState(false)

  const releases = [...(history || []), ...snapshot.releases].filter(
    (release) => release.project === project.name,
  )
  const canRollback = releases.some(
    (release) => isRestorable(release) && !currentRelease(snapshot, release),
  )
  const active = snapshot.releases.some(
    (release) => release.project === project.name && !isFinished(release),
  )
  const hasRunning = snapshot.containers.some(
    (container) =>
      container.project === project.name && container.state === 'running',
  )
  const changed = snapshot.config_states[project.name] === 'changed'

  function stop() {
    const machines = (project.runners || []).map((id) =>
      agentName(id, snapshot.agents),
    )
    confirm({
      title: 'Stop ' + project.name,
      description: `Stop this project's managed containers on ${machines.join(', ')}. Persistent volumes remain on their hosts.`,
      label: 'Stop project',
      success: 'Project stopped',
      danger: true,
      run: () => api(path + '/stop', { method: 'POST', body: {} }),
    })
  }

  function deployLabel() {
    if (active) {
      return 'Release in progress'
    }
    return changed ? 'Deploy changes' : 'Deploy'
  }

  return (
    <>
      <button
        className="button"
        disabled={active || dirty || !canRollback}
        title={
          canRollback ? undefined : 'No earlier successful release to restore'
        }
        onClick={() => setRolling(true)}
      >
        <RotateCcw size={15} aria-hidden="true" />
        Rollback
      </button>
      <button
        className="button"
        aria-label="Stop project"
        title="Stop project"
        disabled={active || dirty || !hasRunning}
        onClick={stop}
      >
        <Square size={15} aria-hidden="true" />
        Stop
      </button>
      <button
        className="button primary"
        disabled={active || dirty}
        onClick={() => setDeploying(true)}
      >
        <Play size={15} aria-hidden="true" />
        {deployLabel()}
      </button>
      {rolling && (
        <RollbackProject project={project} onClose={() => setRolling(false)} />
      )}
      {deploying && (
        <DeployProject project={project} onClose={() => setDeploying(false)} />
      )}
    </>
  )
}

function isRestorable(release: Release) {
  return (
    release.status === 'succeeded' &&
    !release.artifacts_expired &&
    !!(release.image || Object.keys(release.images || {}).length)
  )
}
