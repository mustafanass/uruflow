import { Clock, UserRound } from 'lucide-react'

import { useWorkspace } from '@/shared/hooks'
import type { Metrics, Snapshot } from '@/shared/types'
import {
  Code,
  type Fact,
  Facts,
  MetricChart,
  Notice,
  Panel,
  Spinner,
  type Stat,
  StatStrip,
} from '@/shared/ui'
import { hostStats } from '@/shared/ui/host-stats'
import { Uptime } from '@/shared/ui/RelativeTime'
import { bytes } from '@/shared/utils'

import { serverStatus } from './server-status'

export function ServerOverview() {
  const { snapshot, stale, connection, fleetAccess } = useWorkspace()
  if (!snapshot) {
    return <Spinner />
  }
  const { host } = snapshot
  const status = serverStatus(
    snapshot.registry,
    !stale && connection === 'live',
  )
  return (
    <>
      <StatStrip label="Server usage" stats={serverStats(host)} />
      {status && (
        <Notice title={status.title} tone={status.tone}>
          <p>{status.detail}</p>
        </Notice>
      )}
      {!!host?.errors?.length && (
        <Notice title="Some usage could not be read" tone="warn">
          {host.errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </Notice>
      )}
      {fleetAccess ? <ServerCharts /> : <YourAccess />}
      <Panel>
        <Facts items={serverFacts(snapshot, fleetAccess)} />
      </Panel>
    </>
  )
}

function serverStats(host: Metrics | undefined) {
  const stats: Stat[] = hostStats(host)
  if (host?.uptime) {
    stats.push({
      label: 'uruflow up for',
      icon: Clock,
      value: <Uptime seconds={host.uptime} observedAt={host.collected_at} />,
    })
  }
  return stats
}

function ServerCharts() {
  const { samples } = useWorkspace()
  const history = samples('server')
  return (
    <>
      <div className="two-columns">
        <MetricChart
          title="CPU"
          samples={history}
          field="cpu"
          format={(value) => value.toFixed(1) + '%'}
        />
        <MetricChart
          title="Memory"
          samples={history}
          field="memory"
          format={bytes}
        />
      </div>
      <p className="subtle-note">The charts start when you open uruflow.</p>
    </>
  )
}

function YourAccess() {
  const { session } = useWorkspace()
  return (
    <Panel
      title="Your access"
      icon={UserRound}
      detail="Server usage and the registry are shown to people with access to all projects."
    >
      <Facts
        items={[
          ['Projects', session.user?.projects?.join(', ') || 'None'],
          ['Session', 'Ends after 30 idle minutes, or eight hours at most'],
        ]}
      />
    </Panel>
  )
}

function serverFacts({ host, ...snapshot }: Snapshot, fleetAccess: boolean) {
  const facts: Fact[] = [
    ['Server', snapshot.server_name],
    ['Version', snapshot.version],
  ]
  if (!fleetAccess) {
    return facts
  }
  const load = host?.load_avg?.map((value) => value.toFixed(2)).join(', ')
  facts.push(
    ['Registry', <Code value={snapshot.registry_address} />],
    ['CPUs', host?.cpu_cores],
    ['Load average', load],
    [
      'Machine up',
      host?.host_uptime ? (
        <Uptime seconds={host.host_uptime} observedAt={host.collected_at} />
      ) : (
        ''
      ),
    ],
  )
  return facts
}
