import type { Release } from '@/shared/types'
import { Badge } from '@/shared/ui'

import { releaseText } from './release-summary'

export function ReleaseBadge({ release }: { release: Release }) {
  return <Badge value={release.status} label={releaseText(release)} />
}
