import { statusTone } from '@/shared/utils/status'

export function Badge({
  value,
  label,
  tone,
}: {
  value?: string
  label?: string
  tone?: string
}) {
  const state = value || 'unknown'
  const text = label || state.replaceAll('_', ' ')
  return (
    <span className={'badge tone-' + (tone || statusTone(state))}>
      <i aria-hidden="true" />
      {text.charAt(0).toLowerCase() + text.slice(1)}
    </span>
  )
}
