import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  agentReports,
  followsSetting,
  isConnected,
} from '../src/features/settings/agent-reports.ts'
import type { Agent } from '../src/shared/types/runtime.ts'

function agent(name: string, seconds?: number, status = 'online') {
  return { name, status, metrics: { metrics_sec: seconds } } as Agent
}

test('agents are grouped by the interval they really use', () => {
  const reports = agentReports([
    agent('edge-02', 10),
    agent('edge-01', 10),
    agent('slow', 60),
    agent('away', 10, 'offline'),
  ])
  assert.deepEqual(
    reports.map(({ title, agents }) => [
      title,
      agents.map((found) => found.name).join(),
    ]),
    [
      ['Every 10 seconds', 'edge-01,edge-02'],
      ['Every 60 seconds', 'slow'],
      ['Not connected', 'away'],
    ],
  )
  assert.deepEqual(
    reports.map((group) => followsSetting(group, 10)),
    [true, false, true],
  )
  assert.deepEqual(reports.map(isConnected), [true, true, false])
})

test('an agent without a report is not blamed for ignoring the setting', () => {
  const [group] = agentReports([agent('new')])
  assert.equal(group.title, 'No report yet')
  assert.equal(followsSetting(group, 10), true)
})
