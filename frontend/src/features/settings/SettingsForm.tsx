import { type FormEvent, type ReactNode, useState } from 'react'

import { useWorkspace } from '@/shared/hooks'
import { LoadingIndicator } from '@/shared/ui'
import { errorText } from '@/shared/utils'

export function SettingsForm({
  changed,
  pending = '',
  label = 'Save',
  success,
  save,
  reset,
  children,
}: {
  changed: boolean
  pending?: string
  label?: string
  success: string
  save: () => Promise<void>
  reset: () => void
  children: ReactNode
}) {
  const { notify } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await save()
      notify(success)
    } catch (failure) {
      setError(errorText(failure))
    }
    setBusy(false)
  }
  function cancel() {
    setError('')
    reset()
  }
  return (
    <form className="panel setting-rows" onSubmit={submit}>
      {children}
      {(changed || pending) && (
        <div className="setting-save">
          {error ? (
            <p className="danger-text" role="alert">
              {error}
            </p>
          ) : (
            <p>{pending}</p>
          )}
          {changed && (
            <button
              type="button"
              className="button small"
              disabled={busy}
              onClick={cancel}
            >
              Cancel
            </button>
          )}
          <button
            className="button primary small"
            disabled={busy}
            aria-busy={busy}
          >
            {busy && <LoadingIndicator small />}
            {busy ? 'Saving…' : label}
          </button>
        </div>
      )}
    </form>
  )
}
