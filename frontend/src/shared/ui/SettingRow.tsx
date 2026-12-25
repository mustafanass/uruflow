import type { ReactNode } from 'react'

import type { LucideIcon } from 'lucide-react'

import { ResourceIcon } from './ResourceTitle'

export function SettingRow({
  icon,
  title,
  detail,
  id,
  children,
}: {
  icon: LucideIcon
  title: string
  detail?: ReactNode
  id?: string
  children?: ReactNode
}) {
  return (
    <div className="setting-row">
      <ResourceIcon icon={icon} />
      <div>
        {id ? <label htmlFor={id}>{title}</label> : <h3>{title}</h3>}
        {detail && <p id={id && id + '-detail'}>{detail}</p>}
      </div>
      {children && <div>{children}</div>}
    </div>
  )
}
