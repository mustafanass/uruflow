import { useEffect } from 'react'

import { ScrollText } from 'lucide-react'

import { useLoad } from '@/shared/hooks'
import { useVisible } from '@/shared/hooks/useVisible'
import type { Audit } from '@/shared/types'
import {
  Badge,
  DataTable,
  ErrorState,
  Panel,
  ResourceTitle,
  Spinner,
} from '@/shared/ui'
import { time } from '@/shared/utils'

export function AuditLog() {
  const visible = useVisible()
  const { data, error, loading, reload } = useLoad<Audit[]>(
    '/api/audit',
    visible,
  )
  useEffect(() => {
    if (!visible) {
      return
    }
    const timer = window.setInterval(reload, 10000)
    return () => clearInterval(timer)
  }, [visible, reload])
  if (error) {
    return <ErrorState message={error} retry={reload} />
  }
  if (loading && !data) {
    return <Spinner />
  }
  return (
    <Panel>
      <DataTable
        scope="audit-log"
        rows={data || []}
        rowKey={(entry) => String(entry.id)}
        searchText={(entry) =>
          [entry.actor, entry.action, entry.resource, entry.outcome].join(' ')
        }
        placeholder="Find an action…"
        empty="No actions recorded yet"
        columns={[
          {
            key: 'action',
            title: 'Action',
            className: 'nowrap',
            render: (entry) => (
              <ResourceTitle
                icon={ScrollText}
                name={entry.action}
                detail={'by ' + entry.actor}
              />
            ),
            sort: (entry) => entry.action,
          },
          {
            key: 'resource',
            title: 'On',
            render: (entry) => (
              <span className="event-message">{entry.resource}</span>
            ),
          },
          {
            key: 'outcome',
            title: 'Status',
            render: (entry) => <Badge value={entry.outcome} />,
            sort: (entry) => entry.outcome,
          },
          {
            key: 'time',
            title: 'When',
            className: 'nowrap',
            render: (entry) => (
              <span className="muted">{time(entry.created_at)}</span>
            ),
            sort: (entry) => Date.parse(entry.created_at) || 0,
            descending: true,
          },
        ]}
      />
    </Panel>
  )
}
