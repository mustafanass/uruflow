import { type ReactNode } from 'react'

import type { LucideIcon } from 'lucide-react'

import { ResourceIcon } from './ResourceTitle'

export function Panel({
  title,
  icon,
  detail,
  actions,
  children,
  className = '',
}: {
  title?: string
  icon?: LucideIcon
  detail?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={'panel ' + className}>
      {(title || actions) && (
        <div className="panel-heading">
          {icon && <ResourceIcon icon={icon} />}
          <div>
            {title && <h2>{title}</h2>}
            {detail && <p>{detail}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
