import type { ReactNode } from 'react'

import { Container, ScrollText, Server } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Project, Snapshot } from '@/shared/types'
import { agentName } from '@/shared/utils'
import { statusTone } from '@/shared/utils/status'

import { containerPath } from '../containers/container-path'
import {
  failureReason,
  isFailing,
  type Workload,
  workloadStatement,
} from '../containers/workload'
import { WorkloadTime } from '../containers/WorkloadTime'
import type { ProjectService } from './project-service'
import { projectReleases } from './project-summary'
import { ServiceFacts } from './ServiceFacts'
import { ServiceReason } from './ServiceReason'

export function ServiceDetails({
  service,
  services,
  project,
  snapshot,
  onOpen,
  children,
}: {
  service: ProjectService
  services: Map<string, ProjectService>
  project: Project
  snapshot: Snapshot
  onOpen: (name: string) => void
  children?: ReactNode
}) {
  const { workloads } = service
  return (
    <div className="service-details">
      {children}
      {workloads.map((workload) => (
        <Instance
          key={workload.key}
          workload={workload}
          machine={agentName(workload.agentID, snapshot.agents)}
          detailed={workloads.length > 1}
        />
      ))}
      <ServiceFacts
        service={service}
        services={services}
        project={project}
        deployed={projectReleases(project, snapshot).deployed}
        onOpen={onOpen}
      />
    </div>
  )
}

function Instance({
  workload,
  machine,
  detailed,
}: {
  workload: Workload
  machine: string
  detailed: boolean
}) {
  const { agentID, container } = workload
  const failing = isFailing(workload)
  const path = container && containerPath(container)
  return (
    <div className="service-instance">
      {failing && (
        <ServiceReason state={workload.state} text={failureReason(workload)} />
      )}
      <Server size={15} aria-hidden="true" />
      <p>
        <Link to={'/agents/' + segment(agentID)}>{machine}</Link>
        {detailed && (
          <span
            className={
              failing ? 'tone-' + statusTone(workload.state) : undefined
            }
          >
            {workloadStatement(workload)}
          </span>
        )}
        {detailed && container && (
          <span>
            <WorkloadTime workload={workload} container={container} />
          </span>
        )}
      </p>
      {path && (
        <nav aria-label={'Container on ' + machine}>
          <Link className="button small" to={path + '?tab=Logs'}>
            <ScrollText size={14} />
            Logs
          </Link>
          <Link className="button small" to={path + '?tab=Overview'}>
            <Container size={14} />
            Open container
          </Link>
        </nav>
      )}
    </div>
  )
}
