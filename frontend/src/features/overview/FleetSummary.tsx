import { Boxes, Container, Radio, Server } from 'lucide-react'

import { useWorkspace } from '@/shared/hooks'
import { StatStrip } from '@/shared/ui'
import { containerState, isOnline } from '@/shared/utils'

import { isFinished } from '../releases/release-summary'

export function FleetSummary() {
  const { snapshot } = useWorkspace()
  if (!snapshot) return null
  const online = snapshot.agents.filter(isOnline).length
  const running = snapshot.containers.filter((container) =>
    ['running', 'healthy'].includes(containerState(container, snapshot)),
  ).length
  const active = snapshot.releases.filter(
    (release) => !isFinished(release),
  ).length
  const items = [
    {
      label: 'Projects',
      value: snapshot.projects.length,
      detail: snapshot.projects.length === 1 ? 'environment' : 'environments',
      to: '/projects',
      icon: Boxes,
    },
    {
      label: 'Agents',
      value: online + ' / ' + snapshot.agents.length,
      detail: snapshot.agents.length ? 'online' : 'No agents enrolled',
      to: '/agents',
      icon: Server,
    },
    {
      label: 'Containers',
      value: running,
      detail: 'running',
      to: '/agents?tab=Containers',
      icon: Container,
    },
    {
      label: 'Releases',
      value: active,
      detail: 'in progress',
      to: '/projects?tab=Releases',
      icon: Radio,
    },
  ]
  return <StatStrip label="Fleet summary" stats={items} />
}
