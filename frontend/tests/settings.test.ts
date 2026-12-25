import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  agentReports,
  followsSetting,
  isConnected,
} from '../src/features/settings/agent-reports.ts'
import { serverStatus } from '../src/features/settings/server-status.ts'
import {
  sectionForSystemTab,
  visibleSections,
} from '../src/features/settings/settings-sections.ts'
import type { Agent } from '../src/shared/types/runtime.ts'

function labels(canAdmin: boolean, fleetAccess: boolean) {
  return visibleSections(canAdmin, fleetAccess).map((section) => section.label)
}

test('settings shows each role only the tabs it can use', () => {
  assert.deepEqual(labels(false, false), ['Server'])
  assert.deepEqual(labels(false, true), ['Server', 'Registry'])
  assert.deepEqual(labels(true, true), [
    'Server',
    'Registry',
    'Webhooks',
    'Agents',
    'Access',
    'Audit log',
  ])
})

test('old system links open the matching settings tab', () => {
  assert.equal(sectionForSystemTab('Access'), 'access')
  assert.equal(sectionForSystemTab('Audit log'), 'audit')
  assert.equal(sectionForSystemTab('Settings'), 'server')
  assert.equal(sectionForSystemTab(null), 'server')
})

test('the server page warns about a lost connection before the registry', () => {
  assert.equal(
    serverStatus('unavailable', false)?.title,
    'Not receiving updates',
  )
  assert.equal(serverStatus('unavailable', true)?.tone, 'bad')
  assert.equal(serverStatus('maintenance', true)?.tone, 'warn')
  assert.equal(serverStatus('healthy', true), null)
})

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
