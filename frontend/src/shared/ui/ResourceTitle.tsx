import type { ReactNode } from 'react'

import type { LucideIcon } from 'lucide-react'

export function ResourceIcon({
  icon: Icon,
  large = false,
}: {
  icon: LucideIcon
  large?: boolean
}) {
  return (
    <span className={'resource-icon' + (large ? ' is-large' : '')}>
      <Icon size={large ? 22 : 17} aria-hidden="true" />
    </span>
  )
}

export function ResourceTitle({
  icon,
  name,
  detail,
}: {
  icon: LucideIcon
  name: ReactNode
  detail?: ReactNode
}) {
  return (
    <div className="resource-title">
      <ResourceIcon icon={icon} />
      <div>
        <strong>{name}</strong>
        {detail && <small>{detail}</small>}
      </div>
    </div>
  )
}
