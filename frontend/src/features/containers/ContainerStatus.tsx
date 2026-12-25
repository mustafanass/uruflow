import { Clock, Cpu, Hash, MemoryStick, RotateCcw } from 'lucide-react'

import type { Agent, Container, Project, Release } from '@/shared/types'
import { Notice, type NoticeTone, type Stat, StatStrip } from '@/shared/ui'
import { ElapsedTime, RelativeTime } from '@/shared/ui/RelativeTime'
import { bytes, count } from '@/shared/utils'

import { ReleaseGap } from './ReleaseGap'
import {
  blockTone,
  cpuShare,
  dependents,
  failureReason,
  isFailing,
  type Workload,
  workloadStatement,
} from './workload'
import { isKnown } from './WorkloadTime'

export function ContainerStatus({
  workload,
  container,
  project,
  deployed,
  host,
  removed,
}: {
  workload: Workload
  container: Container
  project: Project | undefined
  deployed: Release | undefined
  host: Agent | undefined
  removed: boolean
}) {
  if (removed) {
    return (
      <Notice title="This container was removed">
        <p>
          It is no longer on its machine. Its last report and the loaded logs
          stay here until you leave.
        </p>
      </Notice>
    )
  }
  return (
    <>
      <StatStrip
        label="Container usage"
        stats={containerStats(workload, container, host)}
      />
      <ContainerNotice
        workload={workload}
        project={project}
        deployed={deployed}
      />
    </>
  )
}

function ContainerNotice({
  workload,
  project,
  deployed,
}: {
  workload: Workload
  project: Project | undefined
  deployed: Release | undefined
}) {
  if (workload.state === 'unknown') {
    return (
      <Notice title="Not reporting" tone="warn">
        <p>Its machine stopped reporting, so its state now is not known.</p>
      </Notice>
    )
  }
  if (!workload.configured) {
    return (
      <Notice title="Not part of the project now" tone="warn">
        <p>The project’s current configuration does not include it.</p>
      </Notice>
    )
  }
  if (!isFailing(workload)) {
    return null
  }
  const reason = failureReason(workload)
  const neededBy = project ? dependents(workload.service, project) : []
  return (
    <Notice title={workloadStatement(workload)} tone={noticeTone(workload)}>
      {reason && <p>{reason}</p>}
      <ReleaseGap workload={workload} deployed={deployed} />
      {neededBy.length > 0 && (
        <p>
          {count(neededBy.length, 'service needs', 'services need')} it:{' '}
          {neededBy.join(', ')}
        </p>
      )}
    </Notice>
  )
}

function noticeTone(workload: Workload): NoticeTone {
  return blockTone(workload) === 'bad' ? 'bad' : 'warn'
}

function containerStats(
  workload: Workload,
  container: Container,
  host: Agent | undefined,
) {
  const stats: Stat[] = []
  if (workload.measured) {
    const limit = container.memory_limit
    stats.push(
      {
        label: 'CPU',
        icon: Cpu,
        value: container.cpu_percent.toFixed(1) + '%',
        share: cpuShare(container, host),
      },
      {
        label: 'Memory',
        icon: MemoryStick,
        value: bytes(container.memory_usage),
        detail: limit > 0 && 'of ' + bytes(limit),
        share: workload.memoryShare,
      },
    )
  }
  const since = timeStat(workload, container)
  if (since) {
    stats.push(since)
  }
  if (workload.state === 'exited' && container.details) {
    stats.push({
      label: 'Exit code',
      icon: Hash,
      value: container.details.exit_code,
    })
  }
  stats.push({
    label: 'Restarts',
    icon: RotateCcw,
    value: container.restart_count,
  })
  return stats
}

function timeStat({ state }: Workload, container: Container): Stat | null {
  const finished = container.details?.finished_at
  if (state === 'unknown') {
    return {
      label: 'Last seen',
      icon: Clock,
      value: <RelativeTime value={container.observed_at} />,
    }
  }
  if (container.state === 'running' && isKnown(container.started_at)) {
    return {
      label: 'Up for',
      icon: Clock,
      value: <ElapsedTime start={container.started_at} />,
    }
  }
  if (['stopped', 'exited'].includes(container.state) && isKnown(finished)) {
    return {
      label: 'Stopped',
      icon: Clock,
      value: <RelativeTime value={finished} />,
    }
  }
  return null
}
