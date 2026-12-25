import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useWorkspace } from '@/shared/hooks'
import type { Alert } from '@/shared/types'

import { activityTimeline, eventTypes } from './activity-timeline'
import { EventTable } from './EventTable'

const scope = 'activity-timeline'

export function ActivityTimeline({ alerts }: { alerts: Alert[] }) {
  const { snapshot } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const agentNames = JSON.stringify(snapshot?.agents.map((agent) => agent.name))
  const entries = useMemo(
    () => (snapshot ? activityTimeline(snapshot, alerts) : []),
    [snapshot?.activity, snapshot?.releases, agentNames, alerts],
  )
  const type = params.get('type') || ''
  const source = params.get('source') || ''
  const sources = new Set(entries.map((entry) => entry.source))
  if (source) {
    sources.add(source)
  }

  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) {
      next.set(key, value)
    } else {
      next.delete(key)
    }
    next.delete(scope + '.page')
    setParams(next, { replace: true })
  }

  return (
    <EventTable
      scope={scope}
      entries={entries.filter(
        (entry) =>
          (!type || entry.type === type) &&
          (!source || entry.source === source),
      )}
      actions={
        <>
          <select
            aria-label="Kind of event"
            name="type"
            value={type}
            onChange={(event) => update('type', event.target.value)}
          >
            <option value="">All events</option>
            {eventTypes.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select
            aria-label="Resource"
            name="source"
            value={source}
            onChange={(event) => update('source', event.target.value)}
          >
            <option value="">All resources</option>
            {[...sources].sort().map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </>
      }
    />
  )
}
