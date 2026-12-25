import type { Agent } from '@/shared/types'

export function isOnline(agent: Agent | undefined) {
  return agent?.status === 'online'
}

export function agentName(id: string, agents: Agent[]) {
  return agents.find((agent) => agent.id === id)?.name || id
}
