import { useWorkspace } from '@/shared/hooks'
import type { Agent } from '@/shared/types'
import { MetricChart } from '@/shared/ui'
import { bytes } from '@/shared/utils'

export function AgentMetrics({ agent }: { agent: Agent }) {
  const { samples } = useWorkspace()
  const history = samples('agent/' + agent.id)
  return (
    <>
      <div className="two-columns">
        <MetricChart
          title="CPU"
          field="cpu"
          samples={history}
          format={(value) => value.toFixed(1) + '%'}
        />
        <MetricChart
          title="Memory"
          field="memory"
          samples={history}
          format={bytes}
        />
      </div>
      <p className="subtle-note">
        The charts start when you open uruflow. CPU is a share of the whole
        machine.
      </p>
    </>
  )
}
