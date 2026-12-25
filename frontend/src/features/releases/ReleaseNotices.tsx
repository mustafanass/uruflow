import type { Release } from '@/shared/types'
import { Notice } from '@/shared/ui'

import { releaseFailures, releaseText } from './release-summary'

export function ReleaseNotices({ release }: { release: Release }) {
  const reasons = releaseFailures(release)
  const failed = release.status === 'failed'
  return (
    <>
      {(failed || reasons.length > 0) && (
        <Notice title={releaseText(release)} tone={failed ? 'bad' : 'neutral'}>
          {reasons.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </Notice>
      )}
      {release.artifacts_expired && (
        <Notice title="It can no longer be restored">
          <p>Its images were cleaned up. The history and logs stay.</p>
        </Notice>
      )}
    </>
  )
}
