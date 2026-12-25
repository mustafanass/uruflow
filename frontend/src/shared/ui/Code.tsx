import { useEffect, useState } from 'react'

import { Check, Copy } from 'lucide-react'

import { useWorkspace } from '@/shared/hooks'

export function CopyButton({
  value,
  label = 'Copy',
}: {
  value: string
  label?: string
}) {
  const [copied, setCopied] = useState(false)
  const { notify } = useWorkspace()
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => setCopied(false), 1800)
      return () => clearTimeout(timer)
    }
  }, [copied])
  return (
    <button
      className="icon-button"
      title={label}
      aria-label={copied ? 'Copied' : label}
      onClick={() =>
        navigator.clipboard
          .writeText(value)
          .then(() => setCopied(true))
          .catch(() =>
            notify(
              'Clipboard access is unavailable. Select and copy the value.',
              'error',
            ),
          )
      }
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}
export function Code({
  value,
  text = value,
  copy = false,
}: {
  value: string
  text?: string
  copy?: boolean
}) {
  return (
    <span className="code-value">
      <code title={text === value ? undefined : value}>{text || '—'}</code>
      {copy && value && <CopyButton value={value} />}
    </span>
  )
}
