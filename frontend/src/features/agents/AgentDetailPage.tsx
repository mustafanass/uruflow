import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'

import { Activity, Server } from 'lucide-react'

import { ContainerTable } from '@/features/containers/ContainerTable'
import { segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import {
  EmptyState,
  PageHeader,
  Panel,
  ResourceIcon,
  Spinner,
  Tabs,
  TabPanel,
} from '@/shared/ui'
import { withTab } from '@/shared/utils/url'

import { hostText } from './agent-summary'
import { AgentBadge } from './AgentBadge'
import { AgentDetails } from './AgentDetails'
import { AgentMetrics } from './AgentMetrics'
import { AgentOverview } from './AgentOverview'
import { AgentRoles } from './AgentRoles'
import { AgentStatus } from './AgentStatus'

const tabs = ['Overview', 'Containers', 'Metrics', 'Details']
const renamedTabs = new Map([
  ['Projects', 'Overview'],
  ['Workloads', 'Containers'],
])

export default function AgentDetailPage() {
  const { id = '' } = useParams()
  const { snapshot } = useWorkspace()
  const [params, setParams] = useSearchParams()
  if (!snapshot) {
    return <Spinner />
  }
  const agent = snapshot.agents.find((candidate) => candidate.id === id)
  if (!agent) {
    return (
      <EmptyState
        title="Agent not found"
        detail="This agent is no longer enrolled."
      />
    )
  }
  const activityPath = '/activity?source=' + segment(agent.name)
  const requested = params.get('tab') || ''
  if (requested === 'Activity') {
    return <Navigate replace to={activityPath} />
  }
  const known = renamedTabs.get(requested) || requested
  const tab = tabs.includes(known) ? known : 'Overview'
  return (
    <>
      <PageHeader
        title={agent.name}
        icon={<ResourceIcon icon={Server} large />}
        status={
          <>
            <AgentBadge agent={agent} />
            <AgentRoles agent={agent} />
          </>
        }
        eyebrow={<Link to="/agents">Agents</Link>}
        description={[hostText(agent), agent.platform]
          .filter(Boolean)
          .join(', ')}
        actions={
          <Link className="button" to={activityPath}>
            <Activity size={15} aria-hidden="true" />
            Activity
          </Link>
        }
      />
      <AgentStatus agent={agent} />
      <Tabs
        items={tabs}
        value={tab}
        onChange={(value) =>
          setParams((current) => withTab(current, value, 'Overview'))
        }
      />
      <TabPanel value={tab}>
        {tab === 'Overview' && (
          <AgentOverview agent={agent} snapshot={snapshot} />
        )}
        {tab === 'Containers' && (
          <Panel>
            <ContainerTable
              containers={snapshot.containers.filter(
                (container) => container.agent_id === id,
              )}
            />
          </Panel>
        )}
        {tab === 'Metrics' && <AgentMetrics agent={agent} />}
        {tab === 'Details' && (
          <AgentDetails agent={agent} snapshot={snapshot} />
        )}
      </TabPanel>
    </>
  )
}
