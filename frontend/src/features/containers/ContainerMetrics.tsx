import { Gauge } from 'lucide-react'

import { RelativeTime } from '@/shared/ui/RelativeTime'
import { useWorkspace } from '@/shared/hooks'
import type { Agent, Container } from '@/shared/types'
import { Facts, MetricChart, Panel } from '@/shared/ui'
import { bytes, fresh } from '@/shared/utils'

export function ContainerMetrics({
  container,
  host,
}: {
  container: Container
  host: Agent | undefined
}) {
  const { samples } = useWorkspace()
  const valid = container.stats_available && fresh(host, container.observed_at)
  const history = samples(
    'container/' + container.agent_id + '/' + container.id,
  )
  const prev = history[history.length - 2],
    latest = history[history.length - 1]
  const elapsed = latest && prev ? (latest.at - prev.at) / 1000 : 0
  const rateValid =
    !!latest &&
    !!prev &&
    elapsed > 0 &&
    elapsed < Math.max(30, (host?.metrics?.metrics_sec || 10) * 3) &&
    latest.rx !== undefined &&
    prev.rx !== undefined &&
    latest.tx !== undefined &&
    prev.tx !== undefined &&
    latest.rx >= prev.rx &&
    latest.tx >= prev.tx
  return (
    <>
      <div className="two-columns">
        <MetricChart
          title="CPU usage"
          field="cpu"
          samples={history}
          format={(value) => value.toFixed(1) + '%'}
        />
        <MetricChart
          title="Memory usage"
          field="memory"
          samples={history}
          format={bytes}
        />
      </div>
      {valid && (
        <Panel
          title="Latest resource counters"
          icon={Gauge}
          detail="Counters are cumulative for this container. Rates require two valid samples."
        >
          <Facts
            items={[
              ['Network received', bytes(container.network_rx)],
              ['Network sent', bytes(container.network_tx)],
              [
                'Receive / send rate',
                rateValid
                  ? `${bytes((latest.rx! - prev.rx!) / elapsed)}/s / ${bytes((latest.tx! - prev.tx!) / elapsed)}/s`
                  : 'Waiting for valid consecutive samples',
              ],
              ['Block bytes read', bytes(container.block_read)],
              ['Block bytes written', bytes(container.block_write)],
              ['Processes', container.pids],
              ['Sample', <RelativeTime value={container.observed_at} />],
            ]}
          />
        </Panel>
      )}
      <p className="subtle-note">
        Trends begin when this workspace opens. Missing samples and counter
        resets do not produce utilization estimates.
      </p>
    </>
  )
}
