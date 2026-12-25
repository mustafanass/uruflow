import type { Agent } from '@/shared/types'
import { isOnline } from '@/shared/utils'
import { statusTone } from '@/shared/utils/status'

export function MachineState({ agent }: { agent: Agent }) {
  const { status } = agent
  if (isOnline(agent)) {
    return null
  }
  return (
    <span className={'machine-state tone-' + statusTone(status)}>{status}</span>
  )
}
