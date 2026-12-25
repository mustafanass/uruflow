import { type ReactNode } from 'react'

export type Fact = [label: string, value: ReactNode]

export function Facts({ items }: { items: Fact[] }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value === undefined || value === null || value === ''
              ? '—'
              : value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
