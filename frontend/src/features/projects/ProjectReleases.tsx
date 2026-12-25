import { ReleaseTable } from '@/features/releases/ReleaseTable'
import { segment } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import { type Release } from '@/shared/types'
import { ErrorState, Panel, Spinner } from '@/shared/ui'

export function ProjectReleases({ name }: { name: string }) {
  const { snapshot } = useWorkspace()
  const { data, error, loading, reload } = useLoad<Release[]>(
    '/api/projects/' + segment(name) + '/releases',
  )
  const byID = new Map((data || []).map((release) => [release.id, release]))
  for (const release of snapshot?.releases || []) {
    if (release.project === name) {
      byID.set(release.id, release)
    }
  }
  const merged = [...byID.values()].sort(
    (first, second) =>
      Date.parse(second.started_at) - Date.parse(first.started_at),
  )
  if (error) {
    return <ErrorState message={error} retry={reload} />
  }
  if (loading && !data) {
    return <Spinner />
  }
  return (
    <Panel>
      <ReleaseTable releases={merged} showProject={false} />
    </Panel>
  )
}
