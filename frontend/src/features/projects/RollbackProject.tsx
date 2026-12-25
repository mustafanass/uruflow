import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api, segment } from '@/shared/api'
import { useLoad } from '@/shared/hooks'
import { type Project, type Release } from '@/shared/types'
import {
  Code,
  EmptyState,
  ErrorState,
  Facts,
  LoadingIndicator,
  Modal,
  Spinner,
} from '@/shared/ui'
import { errorText, short, time } from '@/shared/utils'
import { useWorkspace } from '@/shared/hooks'
import { currentRelease } from './release-state'

export function RollbackProject({
  project,
  onClose,
}: {
  project: Project
  onClose: () => void
}) {
  const { data, error, loading, reload } = useLoad<Release[]>(
    '/api/projects/' + segment(project.name) + '/releases',
  )
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const navigate = useNavigate()
  const { snapshot } = useWorkspace()
  const releases = (data || []).filter(
    (release) =>
      release.status === 'succeeded' &&
      !release.artifacts_expired &&
      (release.image || Object.keys(release.images || {}).length) &&
      !currentRelease(snapshot, release),
  )
  const chosen = releases.find((release) => release.id === selected)

  function releaseChoice() {
    if (loading) {
      return <Spinner />
    }
    if (error) {
      return <ErrorState message={error} retry={reload} />
    }
    if (!releases.length) {
      return <EmptyState title="No successful releases to restore" />
    }
    return (
      <>
        <label>
          Restore release
          <select
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">Choose a successful release</option>
            {releases.map((release) => (
              <option value={release.id} key={release.id}>
                {short(release.id)} · {time(release.started_at)} ·{' '}
                {short(release.commit)}
              </option>
            ))}
          </select>
        </label>
        {chosen && (
          <Facts
            items={[
              ['Release', <Code value={chosen.id} />],
              ['Artifact count', Object.keys(chosen.images || {}).length || 1],
              [
                'Original runners',
                chosen.targets?.map((target) => target.agent_name).join(', '),
              ],
              ['Source commit', <Code value={chosen.commit} />],
            ]}
          />
        )}
      </>
    )
  }

  return (
    <Modal title={'Rollback ' + project.name} onClose={onClose} locked={busy}>
      <p className="modal-description">
        Choose a successful release. URUFLOW restores its recorded configuration
        and exact service artifacts without rebuilding.
      </p>
      {releaseChoice()}
      {failure && (
        <div className="inline-error" role="alert">
          {failure}
        </div>
      )}
      <div className="modal-actions">
        <button className="button" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          className="button primary"
          disabled={!selected || busy}
          aria-busy={busy}
          onClick={async () => {
            setBusy(true)
            try {
              const release = await api<Release>(
                '/api/projects/' + segment(project.name) + '/rollback',
                { method: 'POST', body: { release_id: selected } },
              )
              onClose()
              navigate('/releases/' + segment(release.id) + '?tab=Logs')
            } catch (cause) {
              setFailure(errorText(cause))
              setBusy(false)
            }
          }}
        >
          {busy && <LoadingIndicator small />}
          {busy ? 'Starting…' : 'Restore selected release'}
        </button>
      </div>
    </Modal>
  )
}
