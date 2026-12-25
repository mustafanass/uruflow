import { Link } from 'react-router-dom'

import { GitBranch, Webhook } from 'lucide-react'

import { api, segment } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import type { PushSettings, PushSource } from '@/shared/types'
import {
  DataTable,
  ErrorState,
  Notice,
  Panel,
  ResourceTitle,
  Spinner,
  Switch,
} from '@/shared/ui'

export function ProjectPush({ name }: { name: string }) {
  const { canAdmin, confirm } = useWorkspace()
  const url = '/api/projects/' + segment(name) + '/push'
  const { data, error, loading, reload, setData } = useLoad<PushSettings>(url)
  function toggle(source: PushSource) {
    const enabled = !source.enabled
    confirm({
      title: enabled ? 'Enable deploy on push' : 'Disable deploy on push',
      description: enabled
        ? `Every signed push to ${source.branch} builds and releases the exact commit that was pushed.`
        : `Pushes to ${source.branch} no longer start releases. Running containers stay as they are.`,
      label: enabled ? 'Enable' : 'Disable',
      danger: !enabled,
      success: enabled ? 'Deploy on push enabled' : 'Deploy on push disabled',
      run: async () =>
        setData(
          await api<PushSettings>(url, {
            method: 'PUT',
            body: {
              repository: source.repository,
              branch: source.branch,
              enabled,
            },
          }),
        ),
    })
  }
  if (error) {
    return <ErrorState message={error} retry={reload} />
  }
  if (loading || !data) {
    return <Spinner />
  }
  return (
    <>
      {!data.receiving && (
        <Notice
          title="This server does not receive pushes"
          tone={
            data.sources.some((source) => source.enabled) ? 'warn' : 'neutral'
          }
          action={
            canAdmin && (
              <Link className="button small" to="/settings/webhooks">
                Open webhooks
              </Link>
            )
          }
        >
          {!canAdmin && <p>An administrator can turn it on in Settings.</p>}
        </Notice>
      )}
      <Panel
        title="Deploy on push"
        icon={Webhook}
        detail="A push to an enabled branch builds and releases that exact commit."
      >
        <DataTable
          scope="project-push"
          rows={data.sources}
          rowKey={(source) => source.repository + '@' + source.branch}
          empty="No services build from source"
          columns={[
            {
              key: 'repository',
              title: 'Repository',
              render: (source) => (
                <ResourceTitle
                  icon={GitBranch}
                  name={source.repository}
                  detail={source.branch}
                />
              ),
            },
            {
              key: 'services',
              title: 'Services',
              render: (source) =>
                source.services.map((service) => service || name).join(', '),
            },
            {
              key: 'enabled',
              title: 'Deploy on push',
              render: (source) => (
                <Switch
                  label={`Deploy pushes to ${source.branch} of ${source.repository}`}
                  checked={source.enabled}
                  onChange={() => toggle(source)}
                />
              ),
            },
          ]}
        />
      </Panel>
    </>
  )
}
