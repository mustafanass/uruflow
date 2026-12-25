import { Fragment, type ReactNode, useState } from 'react'

import { isServiceFailing, type ProjectService } from './project-service'
import type {
  ServiceBranch,
  ServiceTree as ServiceTreeData,
} from './service-tree'

const shownTiles = 18

export function ServiceTree({
  tree: { branches, tiles },
  selected,
  card,
  tile,
  details,
}: {
  tree: ServiceTreeData
  selected: string
  card: (service: ProjectService) => ReactNode
  tile: (service: ProjectService) => ReactNode
  details: (service: ProjectService) => ReactNode
}) {
  const grouped = branches.length > 0 && tiles.length > 0
  return (
    <>
      {branches.length > 0 && (
        <section className="service-group">
          <h2>{grouped ? 'Connected services' : 'Services'}</h2>
          <Branches branches={branches} card={card} />
        </section>
      )}
      {tiles.length > 0 && (
        <section className="service-group">
          <h2>{grouped ? 'Independent services' : 'Services'}</h2>
          <Tiles
            services={tiles}
            selected={selected}
            tile={tile}
            details={details}
          />
        </section>
      )}
    </>
  )
}

function Branches({
  branches,
  card,
  failing = false,
}: {
  branches: ServiceBranch[]
  card: (service: ProjectService) => ReactNode
  failing?: boolean
}) {
  return (
    <ul className={'service-branches' + (failing ? ' is-failing' : '')}>
      {branches.map(({ service, branches: dependents }) => (
        <li key={service.name}>
          {card(service)}
          {dependents.length > 0 && (
            <Branches
              branches={dependents}
              card={card}
              failing={isServiceFailing(service)}
            />
          )}
        </li>
      ))}
    </ul>
  )
}

function Tiles({
  services,
  selected,
  tile,
  details,
}: {
  services: ProjectService[]
  selected: string
  tile: (service: ProjectService) => ReactNode
  details: (service: ProjectService) => ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const failing = services.filter(isServiceFailing).length
  const position = services.findIndex((service) => service.name === selected)
  const limit = Math.max(shownTiles, failing, position + 1)
  const visible = expanded ? services : services.slice(0, limit)
  return (
    <>
      <ul className="service-tiles">
        {visible.map((service) => (
          <Fragment key={service.name}>
            <li>{tile(service)}</li>
            {service.name === selected && (
              <li className="service-tiles-details">{details(service)}</li>
            )}
          </Fragment>
        ))}
      </ul>
      {services.length > limit && (
        <button
          className="text-button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show fewer' : `Show ${services.length - limit} more`}
        </button>
      )}
    </>
  )
}
