import { useNavigate } from 'react-router-dom'

import { Trash2 } from 'lucide-react'

import { api, segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { Agent, Project } from '@/shared/types'
import { Panel } from '@/shared/ui'

export function RemoveAgent({
  agent,
  projects,
}: {
  agent: Agent
  projects: Project[]
}) {
  const { confirm } = useWorkspace()
  const navigate = useNavigate()
  const assigned = projects.filter(
    (project) =>
      project.builder === agent.id || project.runners?.includes(agent.id),
  )
  const names = assigned.map((project) => project.name).join(', ')

  async function remove() {
    await api('/api/agents/' + segment(agent.name), { method: 'DELETE' })
    navigate('/agents')
  }

  function request() {
    confirm({
      title: 'Remove ' + agent.name,
      description:
        'Disconnect this agent and revoke its enrollment. Running containers remain.',
      label: 'Remove agent',
      danger: true,
      run: remove,
    })
  }

  return (
    <Panel title="Remove agent" className="danger-section">
      <div className="danger-action">
        <p>
          Revoke this machine’s enrollment. Running containers remain on the
          host.
          {names && ' Unassign it from ' + names + ' first.'}
        </p>
        <button
          className="button danger-subtle"
          disabled={assigned.length > 0}
          onClick={request}
        >
          <Trash2 size={15} aria-hidden="true" />
          Remove agent
        </button>
      </div>
    </Panel>
  )
}
