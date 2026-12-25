import {
  ArrowRight,
  CornerLeftUp,
  CornerRightDown,
  EthernetPort,
  Gauge,
  GitCommitHorizontal,
  HardDrive,
  Network,
} from 'lucide-react'

import type { Mount, Project, Release, Service } from '@/shared/types'
import { bytes, ports } from '@/shared/utils'

import { shortCommit } from '../releases/release-summary'
import { Fact } from './Fact'
import { isServiceFailing, type ProjectService } from './project-service'

export function ServiceFacts({
  service: { definition, name, neededBy },
  services,
  project,
  deployed,
  onOpen,
}: {
  service: ProjectService
  services: Map<string, ProjectService>
  project: Project
  deployed: Release | undefined
  onOpen: (name: string) => void
}) {
  if (!definition) {
    return null
  }
  const { depends_on: needs = [], volumes = [] } = definition
  const networks = networkNames(definition).join(', ')
  const limits = resourceLimits(definition).join(', ')
  const source = deployedSource(definition, project, deployed, name)
  return (
    <dl className="service-facts">
      {needs.length > 0 && (
        <Fact title="Needs" icon={CornerLeftUp}>
          {needs.map((dependency) => (
            <RelatedService
              key={dependency.service}
              service={services.get(dependency.service)}
              condition={dependency.condition}
              onOpen={onOpen}
            />
          ))}
        </Fact>
      )}
      {neededBy.length > 0 && (
        <Fact title="Needed by" icon={CornerRightDown}>
          {neededBy.map((dependent) => (
            <RelatedService
              key={dependent}
              service={services.get(dependent)}
              onOpen={onOpen}
            />
          ))}
        </Fact>
      )}
      {!!definition.ports?.length && (
        <Fact title="Ports" icon={EthernetPort}>
          <span>{ports(definition.ports)}</span>
        </Fact>
      )}
      {networks && (
        <Fact title="Networks" icon={Network}>
          <span>{networks}</span>
        </Fact>
      )}
      {limits && (
        <Fact title="Limits" icon={Gauge}>
          <span>{limits}</span>
        </Fact>
      )}
      {source && (
        <Fact title="Source" icon={GitCommitHorizontal}>
          <span>{source}</span>
        </Fact>
      )}
      {volumes.length > 0 && (
        <Fact title="Volumes" icon={HardDrive}>
          <Volumes volumes={volumes} />
        </Fact>
      )}
    </dl>
  )
}

function Volumes({ volumes }: { volumes: Mount[] }) {
  return (
    <ul className="service-volumes">
      {volumes.map((volume) => (
        <li key={volume.target}>
          <span>{volume.source || 'tmpfs'}</span>
          <ArrowRight size={13} role="img" aria-label="mounted at" />
          <span>{volume.target}</span>
        </li>
      ))}
    </ul>
  )
}

function RelatedService({
  service,
  condition,
  onOpen,
}: {
  service: ProjectService | undefined
  condition?: string
  onOpen: (name: string) => void
}) {
  if (!service) {
    return null
  }
  return (
    <button
      className={isServiceFailing(service) ? 'tone-bad' : undefined}
      onClick={() => onOpen(service.name)}
    >
      {service.label}
      {condition && <small>once {condition}</small>}
    </button>
  )
}

function networkNames(definition: Service) {
  const names = (definition.networks || []).map((network) => network.name)
  if (definition.network) {
    names.push(definition.network)
  }
  return names
}

function resourceLimits({ resources }: Service) {
  const limits: string[] = []
  if (resources?.cpus) {
    limits.push(resources.cpus + ' CPU')
  }
  if (resources?.memory_bytes) {
    limits.push(bytes(resources.memory_bytes))
  }
  return limits
}

function deployedSource(
  definition: Service,
  project: Project,
  deployed: Release | undefined,
  name: string,
) {
  if (definition.image) {
    return ''
  }
  const commit = deployed?.commits?.[name] || deployed?.commit
  const branch = definition.branch || project.branch || ''
  return commit ? `${branch} ${shortCommit(commit)}`.trim() : branch
}
