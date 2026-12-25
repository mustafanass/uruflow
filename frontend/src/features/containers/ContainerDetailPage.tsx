import { useEffect, useState } from 'react'

import { Container as ContainerIcon } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { Container, Snapshot } from '@/shared/types'
import {
  CopyButton,
  EmptyState,
  LogViewer,
  PageHeader,
  Panel,
  ResourceIcon,
  Spinner,
  Tabs,
  TabPanel,
} from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'
import { withTab } from '@/shared/utils/url'

import { projectReleases } from '../projects/project-summary'
import { ContainerMetrics } from './ContainerMetrics'
import { ContainerOverview } from './ContainerOverview'
import { ContainerStatus } from './ContainerStatus'
import { ContainerTerminal } from './ContainerTerminal'
import { RestartContainer } from './RestartContainer'
import { containerWorkload, isFailing, serviceLabel } from './workload'
import { WorkloadBadge } from './WorkloadBadge'

export default function ContainerDetailPage() {
  const { agent = '', id = '' } = useParams()
  const { snapshot } = useWorkspace()
  const observed = snapshot?.containers.find(
    (container) => container.agent_id === agent && container.id === id,
  )
  const [lastKnown, setLastKnown] = useState<Container>()
  useEffect(() => {
    if (observed) setLastKnown(observed)
  }, [observed])
  if (!snapshot) {
    return <Spinner />
  }
  const container =
    observed ||
    (lastKnown?.id === id && lastKnown.agent_id === agent
      ? lastKnown
      : undefined)
  if (!container) {
    return (
      <EmptyState
        title="Container is no longer in the current inventory"
        detail="A replacement may have a new identity. Return to the container list to inspect its current instance."
        action={
          <Link to="/agents?tab=Containers" className="button">
            View containers
          </Link>
        }
      />
    )
  }
  return (
    <ContainerDetail
      key={agent + '/' + id}
      container={container}
      snapshot={snapshot}
      removed={!observed}
    />
  )
}

function ContainerDetail({
  container,
  snapshot,
  removed,
}: {
  container: Container
  snapshot: Snapshot
  removed: boolean
}) {
  const { canOperate } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const workload = containerWorkload(container, snapshot)
  const [firstTab] = useState(() => (isFailing(workload) ? 'Logs' : 'Overview'))

  const operable = canOperate && !!container.project
  const tabs = [
    'Overview',
    'Logs',
    ...(operable ? ['Terminal'] : []),
    'Metrics',
    'Inspect',
  ]
  const requested = params.get('tab') || ''
  const tab = tabs.includes(requested) ? requested : firstTab
  const host = snapshot.agents.find((agent) => agent.id === container.agent_id)
  const project = snapshot.projects.find(
    (candidate) => candidate.name === container.project,
  )
  const label = project
    ? serviceLabel(workload.service, project)
    : workload.service
  const observation = JSON.stringify(container, null, 2)
  return (
    <>
      <PageHeader
        title={label}
        icon={<ResourceIcon icon={ContainerIcon} large />}
        status={removed ? undefined : <WorkloadBadge workload={workload} />}
        eyebrow={
          <>
            <Link to="/agents?tab=Containers">Containers</Link>
            <span>/</span>
            {project ? (
              <Link to={'/projects/' + segment(project.name)}>
                {project.name}
              </Link>
            ) : (
              <span>{container.project || 'Outside any project'}</span>
            )}
          </>
        }
        description={
          <>
            On{' '}
            <Link to={'/agents/' + segment(container.agent_id)}>
              {host?.name || container.agent_id}
            </Link>
            , updated <RelativeTime value={container.observed_at} />
          </>
        }
        actions={
          operable &&
          !removed && (
            <RestartContainer
              container={container}
              label={label}
              snapshot={snapshot}
            />
          )
        }
      />
      <ContainerStatus
        workload={workload}
        container={container}
        project={project}
        deployed={project && projectReleases(project, snapshot).deployed}
        host={host}
        removed={removed}
      />
      <Tabs
        items={tabs}
        value={tab}
        onChange={(value) =>
          setParams((current) => withTab(current, value, firstTab))
        }
      />
      <TabPanel value={tab}>
        {tab === 'Overview' && (
          <ContainerOverview
            container={container}
            project={project}
            checkedAt={workload.check?.checked_at}
          />
        )}
        {tab === 'Terminal' &&
          (!removed && container.state === 'running' ? (
            <ContainerTerminal agent={container.agent_id} id={container.id} />
          ) : (
            <EmptyState
              title="Terminal unavailable"
              detail="A shell opens only in a running container from the current inventory."
            />
          ))}
        {tab === 'Metrics' && (
          <ContainerMetrics container={container} host={host} />
        )}
        {tab === 'Logs' && (
          <LogViewer
            url={`/api/containers/${segment(container.agent_id)}/${segment(container.id)}/logs`}
          />
        )}
        {tab === 'Inspect' && (
          <Panel
            title="Collected observation"
            detail="Credential-free runtime data reported by the agent."
            actions={
              <CopyButton value={observation} label="Copy observation JSON" />
            }
          >
            <pre className="json-view">{observation}</pre>
          </Panel>
        )}
      </TabPanel>
    </>
  )
}
