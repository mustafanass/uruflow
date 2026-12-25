import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  compareAgents,
  hasConnected,
  hostText,
} from '../src/features/agents/agent-summary.ts'
import type { Agent } from '../src/shared/types/runtime.ts'

function agent(name: string, values: Partial<Agent> = {}) {
  return {
    name,
    status: 'online',
    roles: ['runner'],
    host: '10.0.0.5',
    hostname: name,
    ...values,
  } as Agent
}

test('offline agents come first and the rest are ordered by name', () => {
  const agents = [
    agent('runner-02'),
    agent('runner-03', { status: 'offline' }),
    agent('runner-01'),
  ]
  assert.deepEqual(
    agents.sort(compareAgents).map((entry) => entry.name),
    ['runner-03', 'runner-01', 'runner-02'],
  )
})

test('an agent shows its address unless its host name says more', () => {
  assert.equal(hostText(agent('one')), '10.0.0.5')
  assert.equal(hostText(agent('one', { hostname: 'web' })), 'web')
  assert.equal(hostText(agent('one', { hostname: '' })), '10.0.0.5')
})

test('an enrolled agent that never connected is not reported as offline', () => {
  const unused = agent('one', { last_seen: '0001-01-01T00:00:00Z' })
  assert.equal(hasConnected(unused), false)
  assert.equal(
    hasConnected(agent('one', { last_seen: '2026-11-02T10:00:00Z' })),
    true,
  )
})
