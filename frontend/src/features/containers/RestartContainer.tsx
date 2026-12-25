import { RotateCw } from 'lucide-react'

import { api, segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { Container, Snapshot } from '@/shared/types'
import { isOnline } from '@/shared/utils'

import { isFinished } from '../releases/release-summary'

export function RestartContainer({
  container,
  label,
  snapshot,
}: {
  container: Container
  label: string
  snapshot: Snapshot
}) {
  const { confirm } = useWorkspace()
  const host = snapshot.agents.find((agent) => agent.id === container.agent_id)
  const releasing = snapshot.releases.some(
    (release) => release.project === container.project && !isFinished(release),
  )
  const restarting = container.state === 'restarting'

  function blockedReason() {
    if (releasing) {
      return 'A release is in progress for this project'
    }
    return restarting ? 'A restart is in progress' : undefined
  }

  function restart() {
    confirm({
      title: 'Restart ' + label,
      description:
        'Docker stops this container gracefully, then starts it again with the same configuration and data. Open connections and terminal sessions end.',
      label: 'Restart container',
      success: 'Container restarted',
      run: () =>
        api(
          `/api/containers/${segment(container.agent_id)}/${segment(container.id)}/restart`,
          { method: 'POST' },
        ),
    })
  }

  return (
    <button
      className="button"
      disabled={releasing || restarting || !isOnline(host)}
      title={blockedReason()}
      onClick={restart}
    >
      <RotateCw size={15} aria-hidden="true" />
      Restart
    </button>
  )
}
