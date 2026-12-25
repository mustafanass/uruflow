import { Badge } from '@/shared/ui'

import type { StepState } from './release-summary'

const badges: Record<StepState, { label: string; tone: string }> = {
  done: { label: 'done', tone: 'good' },
  running: { label: 'in progress', tone: 'warn' },
  failed: { label: 'failed', tone: 'bad' },
  waiting: { label: 'waiting', tone: 'neutral' },
  skipped: { label: 'skipped', tone: 'neutral' },
}

export function StepBadge({ state }: { state: StepState }) {
  return <Badge {...badges[state]} />
}
