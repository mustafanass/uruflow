import type { Agent } from '@/shared/types'
import { available, bytes, fresh } from '@/shared/utils'

export function MachineUsage({
  agent,
  brief = false,
}: {
  agent: Agent
  brief?: boolean
}) {
  const metrics = agent.metrics
  if (!metrics || !fresh(agent, metrics.collected_at)) {
    return null
  }
  const memory = brief
    ? metrics.memory_percent.toFixed(0) + '%'
    : bytes(metrics.memory_used) + ' of ' + bytes(metrics.memory_total)
  return (
    <span className="machine-usage">
      {available(metrics, 'cpu') && (
        <span>CPU {metrics.cpu_percent.toFixed(0)}%</span>
      )}
      {available(metrics, 'memory') && <span>Memory {memory}</span>}
    </span>
  )
}
