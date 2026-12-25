import { Server } from 'lucide-react'

import { segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { Agent, Snapshot } from '@/shared/types'
import { Badge, DataTable, ResourceTitle, UsageMeter } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'
import { available, bytes, count, fresh, isOnline } from '@/shared/utils'

import { compareAgents, hasConnected, hostText } from './agent-summary'
import { AgentBadge } from './AgentBadge'
import { AgentRoles } from './AgentRoles'

export function AgentTable({ snapshot }: { snapshot: Snapshot }) {
  const { canAdmin } = useWorkspace()
  const offline = snapshot.agents.filter((agent) => !isOnline(agent)).length
  const containers = new Map<string, number>()
  for (const container of snapshot.containers) {
    const previous = containers.get(container.agent_id) || 0
    containers.set(container.agent_id, previous + 1)
  }
  return (
    <DataTable
      scope="agents-page"
      rows={[...snapshot.agents].sort(compareAgents)}
      rowKey={(agent) => agent.id}
      rowHref={(agent) => '/agents/' + segment(agent.id)}
      searchText={searchText}
      placeholder="Find an agent…"
      empty={canAdmin ? 'Connect your first machine' : 'No agents available'}
      emptyDetail={
        canAdmin
          ? 'Enroll a builder to build images and a runner to host your services.'
          : 'Your administrator can enroll agents for your projects.'
      }
      actions={
        offline > 0 && (
          <Badge
            value="offline"
            label={`${offline} of ${count(snapshot.agents.length, 'agent')} offline`}
          />
        )
      }
      columns={[
        {
          key: 'name',
          title: 'Agent',
          className: 'nowrap',
          render: (agent) => (
            <ResourceTitle
              icon={Server}
              name={agent.name}
              detail={hostText(agent) || 'Waiting for its first connection'}
            />
          ),
          sort: (agent) => agent.name,
        },
        {
          key: 'role',
          title: 'Roles',
          render: (agent) => <AgentRoles agent={agent} />,
          sort: (agent) => agent.roles.join(' '),
        },
        {
          key: 'state',
          title: 'Connection',
          render: (agent) => <AgentBadge agent={agent} />,
          sort: (agent) => agent.status,
        },
        {
          key: 'cpu',
          title: 'CPU',
          render: (agent) => <Usage agent={agent} kind="cpu" />,
          sort: (agent) => usageShare(agent, 'cpu') ?? -1,
          descending: true,
        },
        {
          key: 'memory',
          title: 'Memory',
          render: (agent) => <Usage agent={agent} kind="memory" />,
          sort: (agent) => usageShare(agent, 'memory') ?? -1,
          descending: true,
        },
        {
          key: 'containers',
          title: 'Containers',
          render: (agent) => containers.get(agent.id) || 0,
          sort: (agent) => containers.get(agent.id) || 0,
          descending: true,
        },
        {
          key: 'sample',
          title: 'Last seen',
          className: 'nowrap',
          render: (agent) => (
            <span className="muted">
              {hasConnected(agent) ? (
                <RelativeTime value={agent.last_seen} />
              ) : (
                '—'
              )}
            </span>
          ),
          sort: (agent) => Date.parse(agent.last_seen) || 0,
          descending: true,
        },
      ]}
    />
  )
}

function Usage({ agent, kind }: { agent: Agent; kind: 'cpu' | 'memory' }) {
  const share = usageShare(agent, kind)
  const value =
    kind === 'cpu' ? share?.toFixed(1) + '%' : bytes(agent.metrics?.memory_used)
  return <UsageMeter value={share !== null && value} share={share} />
}

function usageShare(agent: Agent, kind: 'cpu' | 'memory') {
  const { metrics } = agent
  if (!metrics || !available(metrics, kind)) {
    return null
  }
  if (!fresh(agent, metrics.collected_at)) {
    return null
  }
  return kind === 'cpu' ? metrics.cpu_percent : metrics.memory_percent
}

function searchText(agent: Agent) {
  return [agent.name, agent.hostname, ...agent.roles, agent.status].join(' ')
}
