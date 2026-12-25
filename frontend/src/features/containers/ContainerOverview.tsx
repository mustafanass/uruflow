import { Container as ContainerIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Container } from '@/shared/types'
import { Code, Facts, Panel } from '@/shared/ui'
import { time } from '@/shared/utils'

import { shortImage } from '../releases/release-summary'
import { ContainerHealth } from './ContainerHealth'
import { ContainerNetwork } from './ContainerNetwork'
import { ContainerStorage } from './ContainerStorage'

export function ContainerOverview({ container }: { container: Container }) {
  const { details } = container
  return (
    <>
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
              [
                'Health check',
                container.health === 'none'
                  ? 'None configured'
                  : container.health,
              ],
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
