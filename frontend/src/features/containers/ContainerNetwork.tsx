import { Network } from 'lucide-react'

import type { ContainerDetails } from '@/shared/types'
import { Code, DataTable, Panel } from '@/shared/ui'

export function ContainerNetwork({
  details,
}: {
  details: ContainerDetails | undefined
}) {
  return (
    <>
      <Panel title="Networks" icon={Network}>
        <DataTable
          scope="container-network"
          rows={details?.networks || []}
          rowKey={(network) => network.name}
          empty={
            details ? 'No networks attached' : 'Network inspection unavailable'
          }
          columns={[
            {
              key: 'name',
              title: 'Network',
              render: (network) => <strong>{network.name}</strong>,
            },
            {
              key: 'address',
              title: 'Address',
              className: 'nowrap',
              render: (network) => <Code value={network.address || ''} />,
            },
            {
              key: 'gateway',
              title: 'Gateway',
              className: 'nowrap',
              render: (network) => <Code value={network.gateway || ''} />,
            },
            {
              key: 'aliases',
              title: 'Aliases',
              render: (network) => (network.aliases || []).join(', ') || '—',
            },
          ]}
        />
      </Panel>
    </>
  )
}
