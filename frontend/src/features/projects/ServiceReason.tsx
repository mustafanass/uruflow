import { CircleAlert } from 'lucide-react'

import { statusTone } from '@/shared/utils/status'

export function ServiceReason({
  state,
  text,
}: {
  state: string
  text: string
}) {
  if (!text) {
    return null
  }
  return (
    <span className="service-reason">
      <CircleAlert
        size={15}
        className={'tone-' + statusTone(state)}
        aria-hidden="true"
      />
      <span>{text}</span>
    </span>
  )
}
