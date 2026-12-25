import { useWorkspace } from '@/shared/hooks'
import type { ConfigChanges as Changes, Project } from '@/shared/types'
import { RelativeTime } from '@/shared/ui/RelativeTime'

import { changeGroups, groupTitle } from './config-changes'
import { projectReleases } from './project-summary'

export function ConfigChanges({
  project,
  comparison: { state, changes },
}: {
  project: Project
  comparison: Changes
}) {
  const { snapshot } = useWorkspace()
  const groups = changeGroups(
    changes,
    project,
    snapshot?.agents || [],
    snapshot?.containers || [],
  )
  const deployed = snapshot && projectReleases(project, snapshot).deployed
  const since = deployed && (
    <>
      , <RelativeTime value={deployed.started_at} />
    </>
  )
  if (state === 'undeployed') {
    return <p className="config-changes-title">This is the first deploy.</p>
  }
  if (state === 'unknown') {
    return (
      <p className="config-changes-title">
        The last deploy did not record its configuration, so changes cannot be
        listed.
      </p>
    )
  }
  if (!changes.length) {
    return (
      <p className="config-changes-title">
        No configuration changes since the last deploy{since}.
      </p>
    )
  }
  return (
    <section className="config-changes" aria-label="Configuration changes">
      <p className="config-changes-title">
        Changes since the last deploy{since}
      </p>
      <ul>
        {groups.map((group) => (
          <li key={group.names.join()}>
            <h3 title={group.names.join(', ')}>
              {groupTitle(group.names)}
              {group.note && <span>{group.note}</span>}
            </h3>
            {group.lines.length > 0 && (
              <dl>
                {group.lines.map((line) => (
                  <div key={line.key}>
                    <dt>
                      {line.title} {line.name && <code>{line.name}</code>}
                    </dt>
                    <dd>{line.text}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
