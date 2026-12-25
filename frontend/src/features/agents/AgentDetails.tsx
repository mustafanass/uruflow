import { Server } from 'lucide-react'

import { useWorkspace } from '@/shared/hooks'
import type { Agent, Snapshot } from '@/shared/types'
import { Code, Facts, Panel } from '@/shared/ui'
import { Uptime } from '@/shared/ui/RelativeTime'
import { isOnline, time } from '@/shared/utils'

import { RemoveAgent } from './RemoveAgent'

export function AgentDetails({
  agent,
  snapshot,
}: {
  agent: Agent
  snapshot: Snapshot
}) {
  const { canAdmin } = useWorkspace()
  const { metrics } = agent
  return (
    <>
      <Panel title="Machine" icon={Server}>
        <Facts
          items={[
            ['Host name', agent.hostname],
            ['Address', agent.host],
            ['Platform', agent.platform],
            ['Agent version', agent.version],
            [
              'Agent running for',
              isOnline(agent) && metrics?.uptime ? (
                <Uptime
                  seconds={metrics.uptime}
                  observedAt={metrics.collected_at}
                />
              ) : (
                ''
              ),
            ],
            ['Last contact', time(agent.last_seen)],
            ['Enrolled', time(agent.registered_at)],
            ['Agent ID', <Code value={agent.id} copy />],
          ]}
        />
      </Panel>
      {canAdmin && <RemoveAgent agent={agent} projects={snapshot.projects} />}
    </>
  )
}
