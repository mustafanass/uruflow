import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { ArrowUpRight, GitBranch, RotateCcw } from 'lucide-react'

import { currentRelease } from '@/features/projects/release-state'
import { segment } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import type { Release } from '@/shared/types'
import {
  Badge,
  EmptyState,
  ErrorState,
  LogViewer,
  PageHeader,
  ResourceIcon,
  Spinner,
  Tabs,
  TabPanel,
} from '@/shared/ui'
import { ElapsedTime, RelativeTime } from '@/shared/ui/RelativeTime'
import { withTab } from '@/shared/utils/url'

import { isFinished, releaseTitle } from './release-summary'
import { ReleaseChanges } from './ReleaseChanges'
import { ReleaseNotices } from './ReleaseNotices'
import { ReleaseOverview } from './ReleaseOverview'
import { ReleasePath } from './ReleasePath'
import { RestoreRelease } from './RestoreRelease'

const tabs = ['Overview', 'Logs', 'Changes']
const renamedTabs = new Map([
  ['Configuration', 'Changes'],
  ['Runner targets', 'Overview'],
  ['Artifacts', 'Overview'],
])

export default function ReleaseDetailPage() {
  const { id = '' } = useParams()
  const { snapshot, canOperate } = useWorkspace()
  const { data, error, loading, reload } = useLoad<Release>(
    '/api/releases/' + segment(id),
  )
  const [params, setParams] = useSearchParams()
  const live = snapshot?.releases.find((candidate) => candidate.id === id)
  const release =
    data?.id === id ? { ...data, ...live, spec: data.spec } : undefined
  const active = !!release && !isFinished(release)
  const requested = params.get('tab') || ''
  const known = renamedTabs.get(requested) || requested
  const fallback = active ? 'Logs' : 'Overview'
  const tab = tabs.includes(known) ? known : fallback
  useEffect(() => {
    if (!params.has('tab') && active) {
      setParams({ tab: 'Logs' }, { replace: true })
    }
  }, [active, params, setParams])
  if (!release) {
    if (error) {
      return <ErrorState message={error} retry={reload} />
    }
    return loading ? <Spinner /> : <EmptyState title="Release not found" />
  }
  const succeeded = release.status === 'succeeded'
  const running = succeeded && currentRelease(snapshot, release)
  const restorable =
    canOperate && succeeded && !release.artifacts_expired && !running
  const agents = snapshot?.agents || []
  const projectPath = '/projects/' + segment(release.project)
  return (
    <>
      <PageHeader
        title={releaseTitle(release)}
        icon={
          <ResourceIcon
            icon={release.trigger === 'rollback' ? RotateCcw : GitBranch}
            large
          />
        }
        status={
          <>
            <Badge value={release.status} />
            {running && <span className="tag">running now</span>}
          </>
        }
        eyebrow={
          <>
            <Link to={projectPath}>{release.project}</Link>
            <span>/</span>
            <Link to={projectPath + '?tab=Releases'}>Releases</Link>
          </>
        }
        description={
          <>
            Started <RelativeTime value={release.started_at} />
            {isFinished(release) && (
              <>
                , took{' '}
                <ElapsedTime
                  start={release.started_at}
                  elapsed={release.duration}
                />
              </>
            )}
          </>
        }
        actions={
          <>
            {restorable && <RestoreRelease release={release} />}
            <Link className="button" to={projectPath}>
              Open project
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </>
        }
      />
      <ReleasePath release={release} agents={agents} />
      <ReleaseNotices release={release} />
      <Tabs
        items={tabs}
        value={tab}
        onChange={(value) => setParams((current) => withTab(current, value))}
      />
      <TabPanel value={tab}>
        {tab === 'Overview' && (
          <ReleaseOverview release={release} agents={agents} />
        )}
        {tab === 'Logs' && (
          <LogViewer url={'/api/releases/' + segment(release.id) + '/logs'} />
        )}
        {tab === 'Changes' && (
          <ReleaseChanges key={release.id} release={release} />
        )}
      </TabPanel>
    </>
  )
}
