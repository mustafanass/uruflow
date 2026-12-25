import { Info } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import type { Agent, Release } from '@/shared/types'
import { Code, Facts, Panel } from '@/shared/ui'
import { time } from '@/shared/utils'

import { isFinished, shortCommit, triggerText } from './release-summary'
import { ReleaseArtifacts } from './ReleaseArtifacts'
import { ReleaseMachines } from './ReleaseMachines'

export function ReleaseOverview({
  release,
  agents,
}: {
  release: Release
  agents: Agent[]
}) {
  return (
    <div className="release-body">
      <div>
        <ReleaseMachines release={release} agents={agents} />
        <ReleaseArtifacts release={release} />
      </div>
      <Panel title="Details" icon={Info}>
        <Facts
          items={[
            [
              'Project',
              <Link to={'/projects/' + segment(release.project)}>
                {release.project}
              </Link>,
            ],
            ['Trigger', triggerText(release)],
            ['Branch', release.branch],
            [
              'Commit',
              release.commit && (
                <Code
                  value={release.commit}
                  text={shortCommit(release.commit)}
                  copy
                />
              ),
            ],
            ['Started', time(release.started_at)],
            [
              'Finished',
              isFinished(release) ? time(release.ended_at) : 'Still running',
            ],
            ['Release ID', <Code value={release.id} copy />],
          ]}
        />
      </Panel>
    </div>
  )
}
