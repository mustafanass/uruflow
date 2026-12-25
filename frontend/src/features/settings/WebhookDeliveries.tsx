import { useEffect } from 'react'

import { GitCommitVertical } from 'lucide-react'

import { shortCommit } from '@/features/releases/release-summary'
import { useLoad } from '@/shared/hooks'
import { useVisible } from '@/shared/hooks/useVisible'
import type { WebhookDelivery } from '@/shared/types'
import {
  Badge,
  DataTable,
  ErrorState,
  Panel,
  ResourceTitle,
  Spinner,
} from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'

export function WebhookDeliveries() {
  const visible = useVisible()
  const { data, error, loading, reload } = useLoad<WebhookDelivery[]>(
    '/api/settings/webhook/deliveries',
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
    <Panel title="Recent pushes" detail="The last 30 days">
      <DataTable
        scope="webhook-deliveries"
        rows={data || []}
        rowKey={(delivery) => delivery.provider + '/' + delivery.delivery_id}
        searchText={searchText}
        placeholder="Find a push…"
        empty="No pushes yet"
        emptyDetail="They appear after a repository webhook sends a signed push."
        columns={[
          {
            key: 'repository',
            title: 'Push',
            render: (delivery) => (
              <ResourceTitle
                icon={GitCommitVertical}
                name={delivery.repository}
                detail={[delivery.branch, shortCommit(delivery.commit)]
                  .filter(Boolean)
                  .join(' ')}
              />
            ),
            sort: (delivery) => delivery.repository,
          },
          {
            key: 'result',
            title: 'Result',
            render: (delivery) => (
              <div className="stacked">
                <Badge value={delivery.result || 'failed'} />
                <small className="event-message">{delivery.detail}</small>
              </div>
            ),
            sort: (delivery) => delivery.result,
          },
          {
            key: 'provider',
            title: 'From',
            render: (delivery) => (
              <span className="tag">{delivery.provider}</span>
            ),
            sort: (delivery) => delivery.provider,
          },
          {
            key: 'received',
            title: 'Received',
            className: 'nowrap',
            render: (delivery) => (
              <span className="muted">
                <RelativeTime value={delivery.received_at} />
              </span>
            ),
            sort: (delivery) => Date.parse(delivery.received_at) || 0,
            descending: true,
          },
        ]}
      />
    </Panel>
  )
}

function searchText(delivery: WebhookDelivery) {
  return [
    delivery.provider,
    delivery.repository,
    delivery.branch,
    delivery.commit,
    delivery.result,
    delivery.detail,
  ].join(' ')
}
