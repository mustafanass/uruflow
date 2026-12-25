import type { ReactNode } from 'react'

import {
  CornerLeftUp,
  CornerRightDown,
  EthernetPort,
  Gauge,
  GitCommitHorizontal,
  HardDrive,
  type LucideIcon,
  Network,
} from 'lucide-react'

import type { Project, Release, Service } from '@/shared/types'
import { bytes, ports } from '@/shared/utils'

import { shortCommit } from '../releases/release-summary'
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
  const source = sourceTags(definition, project, deployed, name)
  const limits = limitTags(definition)
  return (
    <dl className="service-facts">
      <Fact title="Needs" icon={CornerLeftUp}>
        {definition.depends_on?.map((dependency) => (
          <RelatedService
            key={dependency.service}
            service={services.get(dependency.service)}
            condition={dependency.condition}
            onOpen={onOpen}
          />
        ))}
      </Fact>
      <Fact title="Needed by" icon={CornerRightDown}>
        {neededBy.map((dependent) => (
          <RelatedService
            key={dependent}
            service={services.get(dependent)}
            onOpen={onOpen}
          />
        ))}
      </Fact>
      <Fact title="Ports" icon={EthernetPort}>
        {definition.ports?.length ? tags([ports(definition.ports)]) : null}
      </Fact>
      <Fact title="Networks" icon={Network}>
        {tags(networkNames(definition))}
      </Fact>
      <Fact title="Volumes" icon={HardDrive}>
        {tags(volumeNames(definition))}
      </Fact>
      <Fact title="Limits" icon={Gauge}>
        {tags(limits)}
      </Fact>
      <Fact title="Source" icon={GitCommitHorizontal}>
        {tags(source)}
      </Fact>
    </dl>
  )
}

function Fact({
  title,
  icon: Icon,
  children,
}: {
  title: string
  icon: LucideIcon
  children: ReactNode[] | null | undefined
}) {
  if (!children?.length) {
    return null
  }
  return (
    <div>
      <Icon size={15} aria-hidden="true" />
      <dt>{title}</dt>
      <dd className="tag-list">{children}</dd>
    </div>
  )
}

function RelatedService({
  service,
  condition = '',
  onOpen,
}: {
  service: ProjectService | undefined
  condition?: string
  onOpen: (name: string) => void
}) {
  if (!service) {
    return null
  }
  const failing = isServiceFailing(service)
  return (
    <button
      className={'tag' + (failing ? ' tone-bad' : '')}
      onClick={() => onOpen(service.name)}
    >
      {service.label}
      {condition && <small>once {condition}</small>}
    </button>
  )
}

function tags(values: string[]) {
  return values.map((value) => (
    <span className="tag" key={value}>
      {value}
    </span>
  ))
}

function networkNames(definition: Service) {
  const names = (definition.networks || []).map((network) => network.name)
  if (definition.network) {
    names.push(definition.network)
  }
  return names
}

function volumeNames(definition: Service) {
  return (definition.volumes || []).map(
    (volume) => volume.source + ' → ' + volume.target,
  )
}

function limitTags({ resources }: Service) {
  const limits: string[] = []
  if (resources?.cpus) {
    limits.push(resources.cpus + ' CPU')
  }
  if (resources?.memory_bytes) {
    limits.push(bytes(resources.memory_bytes))
  }
  return limits
}

function sourceTags(
  definition: Service,
  project: Project,
  deployed: Release | undefined,
  name: string,
) {
  if (definition.image) {
    return []
  }
  const commit = deployed?.commits?.[name] || deployed?.commit
  return [
    definition.branch || project.branch || '',
    commit ? shortCommit(commit) : '',
  ].filter(Boolean)
}
