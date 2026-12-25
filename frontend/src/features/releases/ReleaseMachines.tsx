import { Server } from 'lucide-react'

import { segment } from '@/shared/api'
import type { Agent, Release } from '@/shared/types'
import { DataTable, Panel, ResourceTitle } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'

import { releaseMachines } from './release-summary'
import { StepBadge } from './StepBadge'

export function ReleaseMachines({
  release,
  agents,
}: {
  release: Release
  agents: Agent[]
}) {
  const machines = releaseMachines(release, agents)
  if (!machines.length) {
    return null
  }
  return (
    <Panel title="Machines" detail="How the deploy went on each machine.">
      <DataTable
        scope="release-machines"
        rows={machines}
        rowKey={(machine) => machine.id}
        rowHref={(machine) => '/agents/' + segment(machine.id)}
        columns={[
          {
            key: 'machine',
            title: 'Machine',
            className: 'nowrap',
            render: (machine) => (
              <ResourceTitle icon={Server} name={machine.name} />
            ),
          },
          {
            key: 'state',
            title: 'Status',
            render: (machine) => <StepBadge state={machine.state} />,
          },
          {
            key: 'result',
            title: 'Result',
            render: (machine) =>
              machine.message || <span className="muted">—</span>,
          },
          {
            key: 'finished',
            title: 'Finished',
            className: 'nowrap',
            render: (machine) => (
              <span className="muted">
                {machine.endedAt ? (
                  <RelativeTime value={machine.endedAt} />
                ) : (
                  '—'
                )}
              </span>
            ),
          },
        ]}
      />
    </Panel>
  )
}
