import { Box } from 'lucide-react'

import type { Release } from '@/shared/types'
import { Code, DataTable, Panel, ResourceTitle } from '@/shared/ui'

import { shortCommit, shortImage } from './release-summary'

export function ReleaseArtifacts({ release }: { release: Release }) {
  const artifacts = Object.entries(release.images || {})
  if (!artifacts.length && release.image) {
    artifacts.push([release.project, release.image])
  }
  if (!artifacts.length) {
    return null
  }
  return (
    <Panel title="Services" detail="The exact commit and image of each one.">
      <DataTable
        scope="release-artifacts"
        rows={artifacts}
        rowKey={([service]) => service}
        columns={[
          {
            key: 'service',
            title: 'Service',
            className: 'nowrap',
            render: ([service]) => (
              <ResourceTitle icon={Box} name={service || release.project} />
            ),
          },
          {
            key: 'commit',
            title: 'Commit',
            className: 'nowrap',
            render: ([service]) => {
              const commit = release.commits?.[service] || release.commit
              return <Code value={commit} text={shortCommit(commit)} />
            },
          },
          {
            key: 'image',
            title: 'Image',
            render: ([, image]) => (
              <Code value={image} text={shortImage(image)} copy />
            ),
          },
        ]}
      />
    </Panel>
  )
}
