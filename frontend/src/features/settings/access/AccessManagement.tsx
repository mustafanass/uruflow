import { useState } from 'react'

import { KeyRound, Plus, Trash2, UserRound } from 'lucide-react'

import { AddUser } from '@/features/settings/access/AddUser'
import { ProjectAccess } from '@/features/settings/access/ProjectAccess'
import { ResetPassword } from '@/features/settings/access/ResetPassword'
import { api, segment } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import { type User } from '@/shared/types'
import {
  DataTable,
  ErrorState,
  Panel,
  ResourceTitle,
  Spinner,
} from '@/shared/ui'
import { time } from '@/shared/utils'

export function AccessManagement() {
  const { data, error, loading, reload } = useLoad<User[]>('/api/users')
  const { session, confirm } = useWorkspace()
  const [editing, setEditing] = useState<User | null>(null)
  const [resetting, setResetting] = useState<User | null>(null)
  const [adding, setAdding] = useState(false)
  const waiting = loading && !data
  return (
    <>
      {error && <ErrorState message={error} retry={reload} />}
      {!error && waiting && <Spinner />}
      {!error && !waiting && (
        <Panel
          title="Users"
          actions={
            <button
              className="button primary small"
              onClick={() => setAdding(true)}
            >
              <Plus size={14} />
              Add user
            </button>
          }
        >
          <DataTable
            scope="access-management"
            rows={data || []}
            rowKey={(user) => user.username}
            searchText={(user) => user.username + ' ' + user.role}
            placeholder="Find a user…"
            columns={[
              {
                key: 'user',
                title: 'User',
                render: (user) => (
                  <ResourceTitle
                    icon={UserRound}
                    name={
                      user.username +
                      (user.username === session.user?.username ? ' (you)' : '')
                    }
                    detail={'Added ' + time(user.created_at)}
                  />
                ),
              },
              {
                key: 'role',
                title: 'Role',
                render: (user) => (
                  <select
                    className="role-select"
                    aria-label={'Role for ' + user.username}
                    value={user.role}
                    onChange={(event) => {
                      const role = event.target.value
                      confirm({
                        title: 'Change ' + user.username + ' to ' + role,
                        description:
                          'This changes the account’s permissions and signs it out of active sessions. The last administrator cannot be demoted.',
                        label: 'Change role',
                        success: 'Role updated',
                        run: async () => {
                          await api(
                            '/api/users/' + segment(user.username) + '/role',
                            { method: 'PUT', body: { role } },
                          )
                          reload()
                          if (user.username === session.user?.username) {
                            window.dispatchEvent(
                              new Event('uruflow:unauthorized'),
                            )
                          }
                        },
                      })
                    }}
                  >
                    <option value="viewer">Viewer</option>
                    <option value="operator">Operator</option>
                    <option value="admin">Administrator</option>
                  </select>
                ),
              },
              {
                key: 'permissions',
                title: 'Projects',
                render: (user) => (
                  <div className="user-projects">
                    <span>{projectsText(user)}</span>
                    {user.role !== 'admin' && (
                      <button
                        className="text-button"
                        onClick={() => setEditing(user)}
                      >
                        Change
                      </button>
                    )}
                  </div>
                ),
              },
              {
                key: 'actions',
                title: '',
                render: (user) =>
                  user.username !== session.user?.username && (
                    <div className="inline-actions">
                      <button
                        className="icon-button"
                        title={'Reset password for ' + user.username}
                        aria-label={'Reset password for ' + user.username}
                        onClick={() => setResetting(user)}
                      >
                        <KeyRound size={16} />
                      </button>
                      <button
                        className="icon-button danger-text"
                        title={'Remove ' + user.username}
                        aria-label={'Remove ' + user.username}
                        onClick={() =>
                          confirm({
                            title: 'Remove user ' + user.username,
                            description:
                              'Remove this account and revoke its access. The last administrator cannot be removed.',
                            label: 'Remove user',
                            success: 'User removed',
                            danger: true,
                            run: async () => {
                              await api(
                                '/api/users/' + segment(user.username),
                                {
                                  method: 'DELETE',
                                },
                              )
                              reload()
                            },
                          })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ),
              },
            ]}
          />
        </Panel>
      )}
      {adding && <AddUser onClose={() => setAdding(false)} saved={reload} />}
      {editing && (
        <ProjectAccess
          user={editing}
          onClose={() => setEditing(null)}
          saved={reload}
        />
      )}
      {resetting && (
        <ResetPassword user={resetting} onClose={() => setResetting(null)} />
      )}
    </>
  )
}

function projectsText({ role, projects }: User) {
  if (role === 'admin' || projects?.includes('*')) {
    return 'All projects'
  }
  return projects?.length ? projects.join(', ') : 'No projects yet'
}
