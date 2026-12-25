import { SquareTerminal } from 'lucide-react'

import type { ContainerDetails } from '@/shared/types'
import { Badge, DataTable, Panel } from '@/shared/ui'
import { time } from '@/shared/utils'

export function ContainerHealth({
  details,
}: {
  details: ContainerDetails | undefined
}) {
  if (!details?.probes?.length) return null
  return (
    <>
      <Panel title="Check output" icon={SquareTerminal}>
        <DataTable
          scope="container-health"
          rows={details?.probes || []}
          rowKey={(probe) => probe.end}
          columns={[
            {
              key: 'time',
              title: 'Finished',
              render: (probe) => time(probe.end),
            },
            {
              key: 'result',
              title: 'Result',
              render: (probe) => (
                <Badge value={probe.exit_code === 0 ? 'succeeded' : 'failed'} />
              ),
            },
            {
              key: 'output',
              title: 'Output',
              render: (probe) => (
                <code className="probe-output">
                  {probe.output || 'No output'}
                </code>
              ),
            },
          ]}
        />
      </Panel>
    </>
  )
}
