import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api, segment } from '@/shared/api'
import { useLoad, useWorkspace } from '@/shared/hooks'
import type { ConfigChanges as Changes, Project, Release } from '@/shared/types'
import { LoadingIndicator, Modal, Spinner } from '@/shared/ui'
import { errorText } from '@/shared/utils'

import { buildsImages, deployNote } from './config-changes'
import { ConfigChanges } from './ConfigChanges'

export function DeployProject({
  project,
  onClose,
}: {
  project: Project
  onClose: () => void
}) {
  const [rebuild, setRebuild] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { notify } = useWorkspace()
  const navigate = useNavigate()
  const comparison = useLoad<Changes>(
    '/api/projects/' + segment(project.name) + '/changes',
  )
  const note = comparison.loading
    ? ''
    : deployNote(project, comparison.data?.state)
  return (
    <Modal title={'Deploy ' + project.name} onClose={onClose} locked={busy}>
      {comparison.loading && (
        <Spinner label="Comparing with the last deploy…" />
      )}
      {comparison.error && (
        <div className="inline-error" role="alert">
          The changes could not be listed. {comparison.error}
        </div>
      )}
      {comparison.data && (
        <ConfigChanges project={project} comparison={comparison.data} />
      )}
      {note && <p className="modal-description">{note}</p>}
      {buildsImages(project) && (
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={rebuild}
            disabled={busy}
            onChange={(event) => setRebuild(event.target.checked)}
          />
          Rebuild all images
        </label>
      )}
      {error && (
        <div className="inline-error" role="alert">
          {error}
        </div>
      )}
      <div className="modal-actions">
        <button className="button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          className="button primary"
          disabled={busy || comparison.loading}
          aria-busy={busy}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              const release = await api<Release>(
                '/api/projects/' + segment(project.name) + '/deploy',
                { method: 'POST', body: { rebuild } },
              )
              notify('Deployment started')
              onClose()
              navigate('/releases/' + segment(release.id) + '?tab=Logs')
            } catch (failure) {
              setError(errorText(failure))
              setBusy(false)
            }
          }}
        >
          {busy && <LoadingIndicator small />}
          {busy ? 'Starting…' : 'Deploy'}
        </button>
      </div>
    </Modal>
  )
}
