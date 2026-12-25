import { type ReactNode, useEffect } from 'react'

import { useSearchParams } from 'react-router-dom'

import { useEscape } from '@/shared/hooks/useEscape'
import type { Snapshot } from '@/shared/types'

import { type ProjectService, projectServices } from './project-service'
import type { ProjectSummary } from './project-summary'
import { serviceTree } from './service-tree'
import { ServiceCard } from './ServiceCard'
import { ServiceDetails } from './ServiceDetails'
import { ServiceKind } from './ServiceKind'
import { ServiceTile } from './ServiceTile'
import { ServiceTree } from './ServiceTree'

export function ProjectOverview({
  summary,
  snapshot,
}: {
  summary: ProjectSummary
  snapshot: Snapshot
}) {
  const [params, setParams] = useSearchParams()
  const { project, state } = summary
  const services = projectServices(summary)
  const selected = services.get(params.get('service') || '')?.name || ''

  function select(name: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (name && name !== current.get('service')) {
          next.set('service', name)
        } else {
          next.delete('service')
        }
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  }

  useEscape(!!selected, () => select(''))

  useEffect(() => {
    if (!selected) {
      return
    }
    const control = document.getElementById('service/' + selected)
    document
      .querySelector('.service-details')
      ?.scrollIntoView({ block: 'nearest' })
    control?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  function open(name: string) {
    select(name)
    document.getElementById('service/' + name)?.focus({ preventScroll: true })
  }

  function details(service: ProjectService, heading?: ReactNode) {
    return (
      <ServiceDetails
        service={service}
        services={services}
        project={project}
        snapshot={snapshot}
        onOpen={open}
      >
        {heading}
      </ServiceDetails>
    )
  }

  return (
    <section className="service-tree" aria-label="Services">
      <ServiceTree
        tree={serviceTree(services)}
        selected={selected}
        details={(service) =>
          details(service, <ServiceKind service={service} project={project} />)
        }
        card={(service) => (
          <ServiceCard
            service={service}
            project={project}
            projectState={state}
            selected={service.name === selected}
            onSelect={select}
          >
            {service.name === selected && details(service)}
          </ServiceCard>
        )}
        tile={(service) => (
          <ServiceTile
            service={service}
            projectState={state}
            selected={service.name === selected}
            onSelect={select}
          />
        )}
      />
    </section>
  )
}
