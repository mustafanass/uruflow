import { type MouseEvent, type ReactNode, useState } from 'react'

import { TriangleAlert } from 'lucide-react'

import { api, segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { Alert } from '@/shared/types'
import { Badge, DataTable, ResourceTitle } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'
import { count } from '@/shared/utils'

export function AlertTable({
  alerts,
  onResolved,
  actions,
}: {
  alerts: Alert[]
  onResolved?: () => void
  actions?: ReactNode
}) {
  const { canOperate, confirm } = useWorkspace()
  const [resolved, setResolved] = useState<Set<string>>(new Set())
  const active: Alert[] = []
  const closed: Alert[] = []
  for (const alert of alerts) {
    if (alert.resolved || resolved.has(alert.id)) {
      closed.push({ ...alert, resolved: true })
    } else {
      active.push(alert)
    }
  }

  function requestResolve(event: MouseEvent, alert: Alert) {
    event.stopPropagation()
    confirm({
      title: 'Resolve alert',
      description: `Resolve “${alert.message}”. If its underlying condition persists, the control plane may raise it again.`,
      label: 'Resolve alert',
      success: 'Alert resolved',
      run: async () => {
        await api('/api/alerts/' + segment(alert.id) + '/resolve', {
          method: 'POST',
          body: {},
        })
        setResolved((previous) => new Set([...previous, alert.id]))
        onResolved?.()
      },
    })
  }

  return (
    <DataTable
      scope="alerts-page"
      rows={[...active, ...closed]}
      rowKey={(alert) => alert.id}
      rowHref={alertPath}
      searchText={(alert) =>
        [
          alert.message,
          alert.agent_name,
          alert.project,
          alert.severity,
          alert.type,
        ].join(' ')
      }
      placeholder="Find an alert…"
      empty="No alerts"
      emptyDetail="uruflow raises an alert here when something needs you."
      actions={
        <>
          {active.length > 0 && (
            <Badge tone="bad" label={count(active.length, 'active alert')} />
          )}
          {actions}
        </>
      }
      columns={[
        {
          key: 'alert',
          title: 'Alert',
          render: (alert) => (
            <ResourceTitle
              icon={TriangleAlert}
              name={alert.message}
              detail={alert.project || alert.agent_name || 'Control plane'}
            />
          ),
        },
        {
          key: 'severity',
          title: 'Severity',
          render: (alert) => <Badge value={alert.severity} />,
          sort: (alert) => alert.severity,
        },
        {
          key: 'state',
          title: 'Status',
          render: (alert) => <Status alert={alert} />,
          sort: (alert) => Number(!!alert.resolved),
        },
        {
          key: 'age',
          title: 'Raised',
          className: 'nowrap',
          render: (alert) => (
            <span className="muted">
              <RelativeTime value={alert.created_at} />
            </span>
          ),
          sort: (alert) => Date.parse(alert.created_at) || 0,
          descending: true,
        },
        ...(canOperate
          ? [
              {
                key: 'actions',
                title: '',
                render: (alert: Alert) =>
                  !alert.resolved && (
                    <button
                      className="button small"
                      onClick={(event) => requestResolve(event, alert)}
                    >
                      Resolve
                    </button>
                  ),
              },
            ]
          : []),
      ]}
    />
  )
}

function Status({ alert }: { alert: Alert }) {
  if (!alert.resolved) {
    return <Badge label="active" tone="bad" />
  }
  return (
    <div className="stacked">
      <Badge value="resolved" />
      {alert.resolved_at && (
        <small>
          <RelativeTime value={alert.resolved_at} />
        </small>
      )}
    </div>
  )
}

function alertPath(alert: Alert) {
  if (alert.project) {
    return '/projects/' + segment(alert.project)
  }
  return alert.agent_id ? '/agents/' + segment(alert.agent_id) : undefined
}
