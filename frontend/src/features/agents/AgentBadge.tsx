import type { Agent } from '@/shared/types'
import { Badge } from '@/shared/ui'

import { hasConnected } from './agent-summary'

export function AgentBadge({ agent }: { agent: Agent }) {
  return hasConnected(agent) ? (
    <Badge value={agent.status} />
  ) : (
    <Badge label="Not connected yet" tone="warn" />
  )
}
