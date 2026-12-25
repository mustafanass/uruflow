import { Boxes, Cpu, MemoryStick, Rocket } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Release, Snapshot } from '@/shared/types'
import { Notice, type Stat, StatStrip } from '@/shared/ui'
import { ElapsedTime, RelativeTime } from '@/shared/ui/RelativeTime'
import { bytes } from '@/shared/utils'

import { isReady } from '../containers/workload'
import {
  releaseFailures,
  releaseText,
  releaseSource,
} from '../releases/release-summary'
import {
  projectReleases,
  projectShares,
  type ProjectSummary,
  projectUsage,
} from './project-summary'

export function ProjectStatus({
  summary,
  snapshot,
}: {
  summary: ProjectSummary
  snapshot: Snapshot
}) {
  const { latest, active, deployed } = projectReleases(
    summary.project,
    snapshot,
  )
  return (
    <>
      <StatStrip
        label="Project summary"
        stats={projectStats(summary, snapshot, deployed)}
      />
      {active && <ActiveRelease release={active} />}
      {latest?.status === 'failed' && <FailedRelease release={latest} />}
    </>
  )
}

function ActiveRelease({ release }: { release: Release }) {
  return (
    <Notice
      title={
        <>
          {releaseText(release)} <ElapsedTime start={release.started_at} />
        </>
      }
      tone="warn"
      action={
        <Link className="button small" to={logsPath(release)}>
          Follow this release
        </Link>
      }
    />
  )
}

function FailedRelease({ release }: { release: Release }) {
  return (
    <Notice
      title={
        <>
          The last deploy failed <RelativeTime value={release.started_at} />
        </>
      }
      tone="bad"
      action={
        <Link className="button small" to={logsPath(release)}>
          See why
        </Link>
      }
    >
      {releaseFailures(release).map((reason) => (
        <p key={reason}>{reason}</p>
      ))}
    </Notice>
  )
}

function projectStats(
  { project, workloads }: ProjectSummary,
  { agents }: Snapshot,
  deployed: Release | undefined,
) {
  const stats: Stat[] = []
  const usage = projectUsage(workloads)
  const shares = projectShares(usage, workloads, agents)
  if (workloads.length) {
    stats.push({
      label: 'Services',
      icon: Boxes,
      value: workloads.filter(isReady).length + ' / ' + workloads.length,
      detail: 'ready',
    })
  }
  if (usage) {
    stats.push(
      {
        label: 'CPU',
        icon: Cpu,
        value: usage.cpu.toFixed(1) + '%',
        share: shares.cpu,
      },
      {
        label: 'Memory',
        icon: MemoryStick,
        value: bytes(usage.memory),
        share: shares.memory,
      },
    )
  }
  if (deployed) {
    stats.push({
      label: project.workflow === 'build_only' ? 'Last build' : 'Last deploy',
      icon: Rocket,
      value: <RelativeTime value={deployed.started_at} />,
      detail: releaseSource(deployed),
      to: '/releases/' + segment(deployed.id),
    })
  }
  return stats
}

function logsPath(release: Release) {
  return '/releases/' + segment(release.id) + '?tab=Logs'
}
