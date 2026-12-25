import type { ReactNode } from 'react'

import { isPressure } from '@/shared/utils/status'

export function UsageBar({ share }: { share: number }) {
  return (
    <i className="usage-bar" aria-hidden="true">
      <b
        className={isPressure(share) ? 'pressure' : undefined}
        style={{ width: Math.min(100, Math.max(0, share)) + '%' }}
      />
    </i>
  )
}

export function UsageMeter({
  value,
  share,
}: {
  value: ReactNode
  share: number | null
}) {
  if (!value) {
    return <span className="muted">—</span>
  }
  return (
    <div className="usage-meter">
      <span>{value}</span>
      {share !== null && <UsageBar share={share} />}
    </div>
  )
}
