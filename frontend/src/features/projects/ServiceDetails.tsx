import type { ReactNode } from 'react'

import {
  CircleAlert,
  Container,
  Rocket,
  ScrollText,
  Server,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Project, Release, Snapshot } from '@/shared/types'
import { agentName } from '@/shared/utils'
import { statusTone } from '@/shared/utils/status'

import { containerPath } from '../containers/container-path'
import { isChecked, releaseGap } from '../containers/health'
import { AfterRelease } from '../containers/ReleaseGap'
import {
  failureReason,
  isFailing,
  type Workload,
  workloadStatement,
} from '../containers/workload'
import { WorkloadTime } from '../containers/WorkloadTime'
import { Fact } from './Fact'
import type { ProjectService } from './project-service'
import { projectReleases } from './project-summary'
import { ServiceFacts } from './ServiceFacts'
import { ServiceHealthFact } from './ServiceHealthFact'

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
  const { deployed } = projectReleases(project, snapshot)
  return (
    <div className="service-details">
      {children}
      {workloads.map((workload) => (
        <Instance
          key={workload.key}
          workload={workload}
          machine={agentName(workload.agentID, snapshot.agents)}
          deployed={deployed}
          detailed={workloads.length > 1}
          checked={isChecked(service.definition)}
        />
      ))}
      <ServiceFacts
        service={service}
        services={services}
        project={project}
        deployed={deployed}
        onOpen={onOpen}
      />
    </div>
  )
}

function Instance({
  workload,
  machine,
  deployed,
  detailed,
  checked,
}: {
  workload: Workload
  machine: string
  deployed: Release | undefined
  detailed: boolean
  checked: boolean
}) {
  const { agentID, container } = workload
  const failing = isFailing(workload)
  const tone = failing ? statusTone(workload.state) : undefined
  const reason = failing ? failureReason(workload) : ''
  const elapsed = releaseGap(workload, deployed)
  return (
    <dl className="service-facts">
      <Fact title="Runs on" icon={Server}>
        <span className="service-machine">
          <Link to={'/agents/' + segment(agentID)}>{machine}</Link>
          {detailed && (
            <small className={tone && 'tone-' + tone}>
              {workloadStatement(workload)}
            </small>
          )}
          {detailed && container && (
            <small>
              <WorkloadTime workload={workload} container={container} />
            </small>
          )}
        </span>
        {container && (
          <ContainerLinks path={containerPath(container)} machine={machine} />
        )}
      </Fact>
      {reason && (
        <Fact title="Reason" icon={CircleAlert} tone={tone}>
          <span>{reason}</span>
        </Fact>
      )}
      {deployed && elapsed > 0 && (
        <Fact title="First failed" icon={Rocket}>
          <span>
            <AfterRelease elapsed={elapsed} release={deployed} />
          </span>
        </Fact>
      )}
      {checked && container && (
        <ServiceHealthFact
          container={container}
          checkedAt={workload.check?.checked_at}
        />
      )}
    </dl>
  )
}

function ContainerLinks({ path, machine }: { path: string; machine: string }) {
  return (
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
  )
}
