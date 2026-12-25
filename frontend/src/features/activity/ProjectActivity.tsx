import { useAlertHistory } from '@/features/alerts/useAlertHistory'
import type { Snapshot } from '@/shared/types'
import { ErrorState, Panel } from '@/shared/ui'

import { activityTimeline } from './activity-timeline'
import { EventTable } from './EventTable'

export function ProjectActivity({
  name,
  snapshot,
}: {
  name: string
  snapshot: Snapshot
}) {
  const history = useAlertHistory()
  return (
    <>
      {history.error && (
        <ErrorState message={history.error} retry={history.reload} />
      )}
      <Panel>
        <EventTable
          scope="project-activity"
          entries={activityTimeline(snapshot, history.rows).filter(
            (entry) => entry.source === name,
          )}
          showSource={false}
        />
      </Panel>
    </>
  )
}
