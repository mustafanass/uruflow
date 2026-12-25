import { Boxes } from 'lucide-react'

import { segment } from '@/shared/api'
import type { Release, Snapshot } from '@/shared/types'
import { Badge, DataTable, ResourceTitle, UsageMeter } from '@/shared/ui'
import { RelativeTime } from '@/shared/ui/RelativeTime'
import { agentName, bytes, count } from '@/shared/utils'

import { WorkloadBlocks } from '../containers/WorkloadBlock'
import { releaseSource } from '../releases/release-summary'
import {
  compareProjects,
  needsAttention,
  noteText,
  projectNote,
  projectPriority,
  projectReleases,
  projectShares,
  projectSummary,
  type ProjectSummary,
  projectUsage,
} from './project-summary'
import { ProjectBadge } from './ProjectBadge'

const namedMachines = 1

interface Row {
  summary: ProjectSummary
  troubled: boolean
  usage: ReturnType<typeof projectUsage>
  shares: ReturnType<typeof projectShares>
  latest: Release | undefined
  machines: string[]
}

export function ProjectTable({
  snapshot,
  canCreate,
}: {
  snapshot: Snapshot
  canCreate: boolean
}) {
  const rows: Row[] = []
  for (const project of snapshot.projects) {
    const summary = projectSummary(project, snapshot)
    const usage = projectUsage(summary.workloads)
    rows.push({
      summary,
      troubled: needsAttention(summary.state),
      usage,
      shares: projectShares(usage, summary.workloads, snapshot.agents),
      latest: projectReleases(project, snapshot).latest,
      machines: (project.runners || []).map((id) =>
        agentName(id, snapshot.agents),
      ),
    })
  }
  rows.sort((first, second) => compareProjects(first.summary, second.summary))
  const troubled = rows.filter((row) => row.troubled).length
  return (
    <DataTable
      scope="projects-page"
      rows={rows}
      rowKey={(row) => row.summary.project.name}
      rowHref={(row) => '/projects/' + segment(row.summary.project.name)}
      searchText={searchText}
      placeholder="Find a project or service…"
      empty={canCreate ? 'Create your first project' : 'No projects available'}
      emptyDetail={
        canCreate
          ? 'Add services and choose the agents that will build or run them.'
          : 'Ask an administrator for project access.'
      }
      actions={
        troubled > 0 && (
          <Badge
            tone="bad"
            label={`${troubled} of ${count(rows.length, 'project')} not ready`}
          />
        )
      }
      columns={[
        {
          key: 'name',
          title: 'Project',
          className: 'nowrap',
          render: (row) => (
            <ResourceTitle
              icon={Boxes}
              name={row.summary.project.name}
              detail={placeText(row)}
            />
          ),
          sort: (row) => row.summary.project.name,
        },
        {
          key: 'state',
          title: 'Status',
          render: (row) => <ProjectBadge summary={row.summary} />,
          sort: (row) => projectPriority(row.summary),
        },
        {
          key: 'services',
          title: 'Services',
          className: 'services-cell',
          render: ({ summary }) => (
            <WorkloadBlocks workloads={summary.workloads} dense />
          ),
          sort: (row) => row.summary.workloads.length,
          descending: true,
        },
        {
          key: 'cpu',
          title: 'CPU',
          render: ({ usage, shares }) => (
            <UsageMeter
              value={usage && usage.cpu.toFixed(1) + '%'}
              share={shares.cpu}
            />
          ),
          sort: (row) => row.usage?.cpu ?? -1,
          descending: true,
        },
        {
          key: 'memory',
          title: 'Memory',
          render: ({ usage, shares }) => (
            <UsageMeter
              value={usage && bytes(usage.memory)}
              share={shares.memory}
            />
          ),
          sort: (row) => row.usage?.memory ?? -1,
          descending: true,
        },
        {
          key: 'latest',
          title: 'Last deploy',
          className: 'nowrap',
          render: ({ latest }) => <LastDeploy latest={latest} />,
          sort: (row) => Date.parse(row.latest?.started_at || '') || 0,
          descending: true,
        },
      ]}
    />
  )
}

function LastDeploy({ latest }: { latest: Release | undefined }) {
  if (!latest) {
    return <span className="muted">—</span>
  }
  const failed = latest.status === 'failed'
  return (
    <div className="stacked">
      <span>
        <RelativeTime value={latest.started_at} />
      </span>
      {failed ? (
        <small className="danger-text">failed</small>
      ) : (
        <small>{releaseSource(latest)}</small>
      )}
    </div>
  )
}

function placeText({ summary: { project }, machines }: Row) {
  if (project.workflow === 'build_only') {
    return 'Build only'
  }
  return machines.length > namedMachines
    ? count(machines.length, 'machine')
    : machines.join('')
}

function searchText({ summary, latest, machines }: Row) {
  const { project, workloads } = summary
  return [
    project.name,
    project.env,
    ...workloads.map((workload) => workload.service),
    ...machines,
    noteText(projectNote(summary)),
    latest?.status,
  ].join(' ')
}
