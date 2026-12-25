import { Rocket } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Release } from '@/shared/types'
import { duration } from '@/shared/utils'

import { releaseTitle } from '../releases/release-summary'
import { releaseGap } from './health'
import type { Workload } from './workload'

export function ReleaseGap({
  workload,
  deployed,
}: {
  workload: Workload
  deployed: Release | undefined
}) {
  const elapsed = releaseGap(workload, deployed)
  if (!deployed || !elapsed) {
    return null
  }
  return (
    <span className="release-gap">
      <Rocket size={15} aria-hidden="true" />
      <span>
        First failed <AfterRelease elapsed={elapsed} release={deployed} />
      </span>
    </span>
  )
}

export function AfterRelease({
  elapsed,
  release,
}: {
  elapsed: number
  release: Release
}) {
  return (
    <>
      {duration(Math.max(1000, elapsed))} after{' '}
      <Link to={'/releases/' + segment(release.id)}>
        {releaseTitle(release).toLowerCase()}
      </Link>
    </>
  )
}
