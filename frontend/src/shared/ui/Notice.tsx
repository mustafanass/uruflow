import type { ReactNode } from 'react'

import { CircleAlert, Info, TriangleAlert } from 'lucide-react'

export type NoticeTone = 'neutral' | 'warn' | 'bad'

const icons = { neutral: Info, warn: TriangleAlert, bad: CircleAlert }

export function Notice({
  title,
  tone = 'neutral',
  action,
  children,
}: {
  title: ReactNode
  tone?: NoticeTone
  action?: ReactNode
  children?: ReactNode
}) {
  const Icon = icons[tone]
  return (
    <section className={'notice tone-' + tone} aria-label="Status">
      <Icon size={18} aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        {children}
      </div>
      {action}
    </section>
  )
}
