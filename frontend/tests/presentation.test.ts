import assert from 'node:assert/strict'
import { test } from 'node:test'

import { currentRelease } from '../src/features/projects/release-state.ts'
import type { Release } from '../src/shared/types/release.ts'
import type { Snapshot } from '../src/shared/types/observation.ts'
import { bytes, count, duration } from '../src/shared/utils/format.ts'
import { statusTone } from '../src/shared/utils/status.ts'

test('rollout phases are amber while failures remain distinct', () => {
  for (const state of [
    'pending',
    'building',
    'deploying',
    'releasing',
    'starting',
  ])
    assert.equal(statusTone(state), 'warn')
  assert.equal(statusTone('degraded'), 'bad')
  assert.equal(statusTone('unhealthy'), 'bad')
  assert.equal(statusTone('exited'), 'bad')
  assert.equal(statusTone('running'), 'good')
})

test('rounds small transfer rates to whole bytes', () => {
  assert.equal(bytes(0.9995002498750625), '1 B')
  assert.equal(bytes(0), '0 B')
  assert.equal(bytes(512), '512 B')
  assert.equal(bytes(1536), '1.5 KiB')
  assert.equal(bytes(undefined), 'Unavailable')
})

test('formats long uptime without an unbounded minute count', () => {
  assert.equal(duration(5252 * 60000 + 55000), '3d 15h')
  assert.equal(duration(3599000), '59m 59s')
  assert.equal(duration(3600000), '1h 0m')
  assert.equal(duration(86400000), '1d 0h')
  assert.equal(duration(Number.NaN), '—')
})

test('uses singular nouns for one resource and plural nouns for empty fleets', () => {
  assert.equal(count(1, 'service'), '1 service')
  assert.equal(count(1, 'target machine'), '1 target machine')
  assert.equal(count(0, 'runner'), '0 runners')
  assert.equal(count(2, 'loaded line'), '2 loaded lines')
})

test('identifies the current release from containers even when the project is degraded', () => {
  const release = { id: 'r1', project: 'commerce' } as Release
  const snapshot = {
    releases: [release],
    project_states: { commerce: 'running' },
    containers: [
      { project: 'commerce', state: 'running', details: { release: 'r1' } },
      { project: 'commerce', state: 'running', details: { release: 'r1' } },
      { project: 'another', state: 'running', details: { release: 'r2' } },
    ],
  } as unknown as Snapshot
  assert.equal(currentRelease(snapshot, release), true)
  snapshot.containers[1].details!.release = 'r2'
  assert.equal(currentRelease(snapshot, release), false)
  snapshot.containers[1].details = undefined
  assert.equal(currentRelease(snapshot, release), false)
  snapshot.project_states.commerce = 'degraded'
  snapshot.containers[1].details = {
    release: 'r1',
    exit_code: 0,
    oom_killed: false,
  }
  assert.equal(currentRelease(snapshot, release), true)
  snapshot.containers = []
  assert.equal(currentRelease(snapshot, release), false)
  assert.equal(currentRelease(null, release), false)
})

test('webhook delivery results reuse the shared status tones', () => {
  assert.equal(statusTone('started'), 'good')
  assert.equal(statusTone('queued'), 'warn')
  assert.equal(statusTone('failed'), 'bad')
  assert.equal(statusTone('ignored'), 'neutral')
})
