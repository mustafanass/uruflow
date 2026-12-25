import type { ReactNode } from 'react'

import {
  Cog,
  GitBranch,
  type LucideIcon,
  Server,
  TriangleAlert,
} from 'lucide-react'

import { Badge, DataTable, ResourceTitle } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'

import type { TimelineEntry } from './activity-timeline'

const icons: Record<TimelineEntry['type'], LucideIcon> = {
  Deployment: GitBranch,
  Agent: Server,
  Alert: TriangleAlert,
  System: Cog,
}

export function EventTable({
  scope,
  entries,
  showSource = true,
  actions,
}: {
  scope: string
  entries: TimelineEntry[]
  showSource?: boolean
  actions?: ReactNode
}) {
  return (
    <DataTable
      scope={scope}
      rows={entries}
      rowKey={(entry) => entry.id}
      rowHref={(entry) => entry.href}
      searchText={(entry) =>
        [entry.message, entry.source, entry.state].join(' ')
      }
      placeholder="Find an event…"
      empty="No events yet"
      emptyDetail="Deploys, agent connections and alerts appear here."
      actions={actions}
      columns={[
        {
          key: 'event',
          title: 'Event',
          render: (entry) => (
            <ResourceTitle
              icon={icons[entry.type]}
              name={entry.message}
              detail={showSource && entry.source}
            />
          ),
        },
        {
          key: 'type',
          title: 'Type',
          className: 'nowrap',
          render: (entry) => entry.type,
          sort: (entry) => entry.type,
        },
        {
          key: 'state',
          title: 'Status',
          render: (entry) => <Badge value={entry.state} />,
          sort: (entry) => entry.state,
        },
        {
          key: 'time',
          title: 'When',
          className: 'nowrap',
          render: (entry) => (
            <span className="muted">
              <RelativeTime value={entry.time} />
            </span>
          ),
          sort: (entry) => Date.parse(entry.time) || 0,
          descending: true,
        },
      ]}
    />
  )
}
