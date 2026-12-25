import assert from 'node:assert/strict'
import { test } from 'node:test'

import { serverStatus } from '../src/features/system/server-status.ts'
import {
  sectionForTab,
  visibleSections,
} from '../src/features/system/system-sections.ts'

function labels(canAdmin: boolean, fleetAccess: boolean) {
  return visibleSections(canAdmin, fleetAccess).map((section) => section.label)
}

test('system shows each role only the tabs it can use', () => {
  assert.deepEqual(labels(false, false), ['Server'])
  assert.deepEqual(labels(false, true), ['Server', 'Images'])
  assert.deepEqual(labels(true, true), [
    'Server',
    'Images',
    'Users',
    'Audit log',
  ])
})

test('links to the earlier system tabs still open the right one', () => {
  assert.equal(sectionForTab('Access'), 'users')
  assert.equal(sectionForTab('Audit log'), 'audit')
  assert.equal(sectionForTab('Server'), 'server')
  assert.equal(sectionForTab(null), 'server')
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
