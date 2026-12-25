import { Container as ContainerIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Container, Project } from '@/shared/types'
import { Code, Facts, Panel } from '@/shared/ui'
import { services, time } from '@/shared/utils'

import { shortImage } from '../releases/release-summary'
import { ContainerHealth } from './ContainerHealth'
import { ContainerNetwork } from './ContainerNetwork'
import { ContainerStorage } from './ContainerStorage'
import { isChecked } from './health'
import { ServiceHealth } from './ServiceHealth'

export function ContainerOverview({
  container,
  project,
  checkedAt,
}: {
  container: Container
  project: Project | undefined
  checkedAt: string | undefined
}) {
  const { details } = container
  const checked = isChecked(
    project &&
      services(project).find(
        (service) => service.name === (container.service || ''),
      ),
  )
  return (
    <>
      {checked && <ServiceHealth container={container} checkedAt={checkedAt} />}
      <ContainerHealth details={details} />
      <div className="two-columns">
        <Panel title="Container" icon={ContainerIcon}>
          <Facts
            items={[
              [
                'Image',
                <Code
                  value={container.image}
                  text={shortImage(container.image)}
                  copy
                />,
              ],
              [
                'Release',
                details?.release && (
                  <Link to={'/releases/' + segment(details.release)}>
                    {details.release}
                  </Link>
                ),
              ],
              ['Ports', details?.ports?.join(', ') || 'None published'],
              ['Health check', healthText(container, checked)],
              ['Started', time(container.started_at)],
              ['Name', <Code value={container.name} copy />],
              ['Container ID', <Code value={container.id} copy />],
            ]}
          />
          {!details && (
            <p className="collection-note">
              Detailed inspection is unavailable. Update this agent and wait for
              its next inventory.
            </p>
          )}
        </Panel>
        <div className="stack">
          <ContainerNetwork details={details} />
          <ContainerStorage details={details} />
        </div>
      </div>
    </>
  )
}

function healthText({ health }: Container, checked: boolean) {
  if (health !== 'none') {
    return health
  }
  return checked ? 'Waiting for the first check' : 'None configured'
}
