import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { LucideIcon } from 'lucide-react'

import { UsageBar } from './UsageMeter'

export interface Stat {
  label: string
  icon: LucideIcon
  value: ReactNode
  detail?: ReactNode
  share?: number | null
  to?: string
}

export function StatStrip({ label, stats }: { label: string; stats: Stat[] }) {
  if (!stats.length) {
    return null
  }
  return (
    <div className="stat-strip" role="group" aria-label={label}>
      {stats.map((stat) =>
        stat.to ? (
          <Link key={stat.label} to={stat.to}>
            <StatContent stat={stat} />
          </Link>
        ) : (
          <div key={stat.label}>
            <StatContent stat={stat} />
          </div>
        ),
      )}
    </div>
  )
}

function StatContent({
  stat: { label, icon: Icon, value, detail, share },
}: {
  stat: Stat
}) {
  return (
    <>
      <Icon size={17} aria-hidden="true" />
      <div>
        <span>{label}</span>
        <strong>
          {value}
          {detail && <small>{detail}</small>}
        </strong>
        {typeof share === 'number' && <UsageBar share={share} />}
      </div>
    </>
  )
}
