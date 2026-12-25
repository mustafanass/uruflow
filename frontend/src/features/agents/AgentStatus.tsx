import { Clock } from 'lucide-react'

import type { Agent } from '@/shared/types'
import { Notice, type Stat, StatStrip } from '@/shared/ui'
import { hostStats } from '@/shared/ui/host-stats'
import { RelativeTime, Uptime } from '@/shared/ui/RelativeTime'
import { fresh, isOnline } from '@/shared/utils'

import { hasConnected } from './agent-summary'

export function AgentStatus({ agent }: { agent: Agent }) {
  const { metrics } = agent
  if (!hasConnected(agent)) {
    return (
      <Notice title="Waiting for its first connection" tone="warn">
        <p>Finish the setup on the machine and start its agent.</p>
      </Notice>
    )
  }
  if (!isOnline(agent)) {
    return (
      <Notice
        title={
          <>
            Offline, last seen <RelativeTime value={agent.last_seen} />
          </>
        }
        tone="bad"
      >
        <p>
          Its containers may still be running, but their state now is not known.
        </p>
      </Notice>
    )
  }
  return (
    <>
      <StatStrip label="Machine usage" stats={machineStats(agent)} />
      {!!metrics?.errors?.length && (
        <Notice title="Some usage could not be read" tone="warn">
          {metrics.errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </Notice>
      )}
    </>
  )
}

function machineStats(agent: Agent) {
  const { metrics } = agent
  const stats: Stat[] = hostStats(
    fresh(agent, metrics?.collected_at) ? metrics : undefined,
  )
  if (metrics?.host_uptime) {
    stats.push({
      label: 'Up for',
      icon: Clock,
      value: (
        <Uptime
          seconds={metrics.host_uptime}
          observedAt={metrics.collected_at}
        />
      ),
    })
  }
  return stats
}
