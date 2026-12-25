import { HardDrive } from 'lucide-react'

import type { ContainerDetails } from '@/shared/types'
import { Code, DataTable, Panel } from '@/shared/ui'

export function ContainerStorage({
  details,
}: {
  details: ContainerDetails | undefined
}) {
  return (
    <Panel title="Storage" icon={HardDrive}>
      <DataTable
        scope="container-storage"
        rows={details?.mounts || []}
        rowKey={(mount) => mount.source + '/' + mount.target}
        empty={details ? 'No storage attached' : 'Mount inspection unavailable'}
        columns={[
          {
            key: 'type',
            title: 'Type',
            render: (mount) => mount.type || 'mount',
          },
          {
            key: 'source',
            title: 'Source',
            render: (mount) => <Code value={mount.source} />,
          },
          {
            key: 'target',
            title: 'Container path',
            render: (mount) => <Code value={mount.target} />,
          },
          {
            key: 'access',
            title: 'Access',
            render: (mount) => (mount.read_only ? 'Read only' : 'Read / write'),
          },
        ]}
      />
    </Panel>
  )
}
