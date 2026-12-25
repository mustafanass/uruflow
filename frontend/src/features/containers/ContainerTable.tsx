import { Container as ContainerIcon } from 'lucide-react'

import { useWorkspace } from '@/shared/hooks'
import type { Container } from '@/shared/types'
import {
  Badge,
  DataTable,
  ResourceTitle,
  Spinner,
  UsageMeter,
} from '@/shared/ui'
import { bytes, count } from '@/shared/utils'

import { containerPath } from './container-path'
import {
  compareWorkloads,
  containerWorkload,
  cpuShare,
  isFailing,
  serviceLabel,
  type Workload,
  workloadNote,
  workloadPriority,
} from './workload'
import { WorkloadBadge } from './WorkloadBadge'

const frequentRestarts = 3

interface Row {
  workload: Workload
  label: string
  machine: string
  cpuShare: number | null
}

export function ContainerTable({ containers }: { containers: Container[] }) {
  const { snapshot } = useWorkspace()
  if (!snapshot) {
    return <Spinner />
  }
  const workloads = containers.map((container) =>
    containerWorkload(container, snapshot),
  )
  const failing = workloads.filter(isFailing).length
  const projects = new Map(
    snapshot.projects.map((project) => [project.name, project]),
  )
  const agents = new Map(snapshot.agents.map((agent) => [agent.id, agent]))
  const rows: Row[] = []
  for (const workload of workloads.sort(compareWorkloads)) {
    const project = projects.get(workload.project)
    const agent = agents.get(workload.agentID)
    rows.push({
      workload,
      label: project
        ? serviceLabel(workload.service, project)
        : workload.service,
      machine: agent?.name || workload.agentID,
      cpuShare: workload.container ? cpuShare(workload.container, agent) : null,
    })
  }
  const machines = new Set(workloads.map((workload) => workload.agentID))
  return (
    <DataTable
      scope="container-table"
      rows={rows}
      rowKey={(row) => row.workload.key}
      rowHref={rowPath}
      searchText={searchText}
      placeholder="Find a container…"
      empty="No containers yet"
      emptyDetail="Containers appear here after a project is deployed."
      actions={
        failing > 0 && (
          <Badge
            tone="bad"
            label={`${failing} of ${count(workloads.length, 'container')} not ready`}
          />
        )
      }
      columns={[
        {
          key: 'name',
          title: 'Container',
          render: ({ workload, label }) => (
            <ResourceTitle
              icon={ContainerIcon}
              name={label}
              detail={workload.project || 'Outside any project'}
            />
          ),
          sort: (row) => row.label,
        },
        {
          key: 'state',
          title: 'Status',
          render: (row) => <WorkloadBadge workload={row.workload} />,
          sort: (row) => workloadPriority(row.workload),
        },
        ...(machines.size > 1
          ? [
              {
                key: 'agent',
                title: 'Machine',
                className: 'nowrap',
                render: (row: Row) => row.machine,
                sort: (row: Row) => row.machine,
              },
            ]
          : []),
        {
          key: 'cpu',
          title: 'CPU',
          render: ({ workload: { container, measured }, cpuShare }) => (
            <UsageMeter
              value={
                measured && container && container.cpu_percent.toFixed(1) + '%'
              }
              share={cpuShare}
            />
          ),
          sort: ({ workload: { container, measured } }) =>
            measured && container ? container.cpu_percent : -1,
          descending: true,
        },
        {
          key: 'memory',
          title: 'Memory',
          render: ({ workload: { container, measured, memoryShare } }) => (
            <UsageMeter
              value={measured && container && bytes(container.memory_usage)}
              share={memoryShare}
            />
          ),
          sort: ({ workload: { container, measured } }) =>
            measured && container ? container.memory_usage : -1,
          descending: true,
        },
        {
          key: 'restarts',
          title: 'Restarts',
          render: (row) => <Restarts count={restartCount(row)} />,
          sort: restartCount,
          descending: true,
        },
      ]}
    />
  )
}

function Restarts({ count }: { count: number }) {
  return (
    <span className={count > frequentRestarts ? 'warning-text' : 'muted'}>
      {count}
    </span>
  )
}

function restartCount({ workload }: Row) {
  return workload.container?.restart_count || 0
}

function rowPath({ workload: { container } }: Row) {
  return container && containerPath(container)
}

function searchText({ workload, machine }: Row) {
  return [
    workload.container?.name,
    workload.project,
    workload.service,
    machine,
    workload.state,
    workloadNote(workload),
  ].join(' ')
}
