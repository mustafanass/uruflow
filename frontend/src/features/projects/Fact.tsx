import type { ReactNode } from 'react'

import type { LucideIcon } from 'lucide-react'

export function Fact({
  title,
  icon: Icon,
  tone,
  children,
}: {
  title: string
  icon: LucideIcon
  tone?: string
  children: ReactNode
}) {
  return (
    <div>
      <Icon size={15} className={tone && 'tone-' + tone} aria-hidden="true" />
      <dt>{title}</dt>
      <dd>{children}</dd>
    </div>
  )
}
