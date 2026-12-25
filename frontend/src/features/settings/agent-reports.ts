import type { Agent } from '@/shared/types'

import { isOnline } from '../../shared/utils/agents.ts'
import { count } from '../../shared/utils/format.ts'
import { compareAgents } from '../agents/agent-summary.ts'

type ReportState = 'reporting' | 'waiting' | 'offline'

export interface AgentReports {
  state: ReportState
  title: string
  seconds: number
  agents: Agent[]
}

export function agentReports(agents: Agent[]) {
  const found = new Map<string, AgentReports>()
  for (const agent of [...agents].sort(compareAgents)) {
    const own = describeReports(agent)
    const reports = found.get(own.title) || own
    reports.agents.push(agent)
    found.set(reports.title, reports)
  }
  return [...found.values()].sort(
    (first, second) =>
      Number(isConnected(second)) - Number(isConnected(first)) ||
      second.agents.length - first.agents.length,
  )
}

export function followsSetting(
  { state, seconds }: AgentReports,
  setting: number,
) {
  return state !== 'reporting' || seconds === setting
}

export function isConnected({ state }: AgentReports) {
  return state !== 'offline'
}

function describeReports(agent: Agent): AgentReports {
  const seconds = agent.metrics?.metrics_sec || 0
  if (!isOnline(agent)) {
    return { state: 'offline', title: 'Not connected', seconds, agents: [] }
  }
  if (!seconds) {
    return { state: 'waiting', title: 'No report yet', seconds, agents: [] }
  }
  return {
    state: 'reporting',
    title: 'Every ' + count(seconds, 'second'),
    seconds,
    agents: [],
  }
}
