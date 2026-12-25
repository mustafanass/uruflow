import { GitBranch, RotateCcw } from 'lucide-react'

import { segment } from '@/shared/api'
import type { Release } from '@/shared/types'
import { DataTable, ResourceTitle } from '@/shared/ui'
import { ElapsedTime, RelativeTime } from '@/shared/ui/RelativeTime'

import {
  isFinished,
  releaseText,
  releaseSource,
  releaseTitle,
  triggerText,
} from './release-summary'
import { MachineMarks } from './MachineMarks'
import { ReleaseBadge } from './ReleaseBadge'

export function ReleaseTable({
  releases,
  showProject = true,
}: {
  releases: Release[]
  showProject?: boolean
}) {
  return (
    <DataTable
      scope="release-table"
      rows={releases}
      rowKey={(release) => release.id}
      rowHref={(release) => '/releases/' + segment(release.id)}
      searchText={searchText}
      placeholder="Find a release…"
      empty="No releases yet"
      emptyDetail="A release appears here each time a project is deployed."
      columns={[
        {
          key: 'release',
          title: 'Release',
          className: 'nowrap',
          render: (release) => (
            <ResourceTitle
              icon={release.trigger === 'rollback' ? RotateCcw : GitBranch}
              name={showProject ? release.project : releaseTitle(release)}
              detail={
                showProject
                  ? releaseSource(release) || releaseTitle(release)
                  : release.branch
              }
            />
          ),
          sort: (release) => release.project,
        },
        {
          key: 'state',
          title: 'Status',
          render: (release) => <ReleaseBadge release={release} />,
          sort: (release) => release.status,
        },
        {
          key: 'trigger',
          title: 'Trigger',
          render: (release) => (
            <span className="tag">{triggerText(release)}</span>
          ),
          sort: triggerText,
        },
        {
          key: 'machines',
          title: 'Machines',
          render: (release) => <MachineMarks release={release} />,
        },
        {
          key: 'duration',
          title: 'Took',
          className: 'nowrap',
          render: (release) => (
            <ElapsedTime
              start={release.started_at}
              elapsed={isFinished(release) ? release.duration : undefined}
            />
          ),
        },
        {
          key: 'started',
          title: 'Started',
          className: 'nowrap',
          render: (release) => (
            <span className="muted">
              <RelativeTime value={release.started_at} />
            </span>
          ),
          sort: (release) => Date.parse(release.started_at) || 0,
          descending: true,
        },
      ]}
    />
  )
}

function searchText(release: Release) {
  return [
    release.id,
    release.project,
    release.status,
    releaseText(release),
    release.branch,
    release.commit,
    triggerText(release),
  ].join(' ')
}
