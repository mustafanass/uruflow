import type { Agent } from '@/shared/types'

import { isOnline } from '../../shared/utils/agents.ts'

export function hasConnected(agent: Agent) {
  return Date.parse(agent.last_seen) > 0
}

export function compareAgents(first: Agent, second: Agent) {
  return (
    Number(isOnline(first)) - Number(isOnline(second)) ||
    first.name.localeCompare(second.name)
  )
}

export function hostText({ name, hostname, host }: Agent) {
  return hostname && hostname !== name ? hostname : host
}
