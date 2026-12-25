import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  releaseFailures,
  releaseMachines,
  releaseSource,
  releaseSteps,
  releaseText,
  releaseTitle,
} from '../src/features/releases/release-summary.ts'
import type { Release, ReleaseTarget } from '../src/shared/types/release.ts'
import type { Agent } from '../src/shared/types/runtime.ts'

const agents = [
  { id: 'first', name: 'runner-01' },
  { id: 'second', name: 'runner-02' },
] as Agent[]

function release(values: Partial<Release> = {}) {
  return {
    id: 'release-1',
    project: 'shop-prod',
    status: 'succeeded',
    trigger: 'manual',
    builder: 'builder',
    builder_name: 'builder-01',
    branch: 'main',
    commit: 'a13bd85f23b05e98',
    images: { api: 'api@sha256:1', worker: 'worker@sha256:2' },
    spec: { workflow: 'build_deploy', runners: ['first', 'second'] },
    ...values,
  } as Release
}

function target(id: string, values: Partial<ReleaseTarget> = {}) {
  return {
    agent_id: id,
    agent_name: agents.find((agent) => agent.id === id)?.name,
    status: 'succeeded',
    ...values,
  } as ReleaseTarget
}

test('a release is named by its commit and says when it is a rollback', () => {
  assert.equal(releaseTitle(release()), 'Release a13bd85')
  assert.equal(
    releaseTitle(release({ trigger: 'rollback' })),
    'Rollback to a13bd85',
  )
  assert.equal(releaseSource(release()), 'main a13bd85')
  assert.equal(
    releaseSource(release({ commits: { api: 'one', worker: 'two' } })),
    '',
  )
})

test('a failure says which stage failed and repeats no reason', () => {
  const build = release({ status: 'failed', images: undefined })
  assert.equal(releaseText(build), 'Build failed')
  const partial = release({
    status: 'failed',
    message: 'rollout stopped',
    targets: [
      target('first'),
      target('second', { status: 'failed', message: 'api is unhealthy' }),
    ],
  })
  assert.equal(releaseText(partial), 'Failed on 1 of 2 machines')
  assert.deepEqual(releaseFailures(partial), [
    'rollout stopped',
    'runner-02: api is unhealthy',
  ])
  assert.deepEqual(
    releaseFailures({ ...partial, message: 'runner-02: api is unhealthy' }),
    ['runner-02: api is unhealthy'],
  )
})

function path(values: Partial<Release>) {
  return releaseSteps(release(values), agents).map((step) => [
    step.title,
    step.state,
    step.name,
    step.detail,
  ])
}

test('the path follows a release from its source to its machines', () => {
  assert.deepEqual(path({ status: 'building', images: undefined }), [
    ['Source', 'done', 'main a13bd85', 'Started by hand'],
    ['Build', 'running', 'builder-01', ''],
    ['Deploy', 'waiting', '2 machines', '0 of 2 done'],
  ])
  assert.deepEqual(
    path({
      status: 'releasing',
      trigger: 'webhook',
      targets: [target('first'), target('second', { status: 'releasing' })],
    }),
    [
      ['Source', 'done', 'main a13bd85', 'Started by a push'],
      ['Build', 'done', 'builder-01', '2 images'],
      ['Deploy', 'running', '2 machines', '1 of 2 done'],
    ],
  )
  assert.deepEqual(path({ targets: [target('first')] }).at(-1), [
    'Deploy',
    'done',
    'runner-01',
    '',
  ])
})

test('the path marks the step that failed and what was never reached', () => {
  const states = (values: Partial<Release>) =>
    path({ status: 'failed', ...values }).map(([, state]) => state)
  assert.deepEqual(states({ images: undefined }), ['done', 'failed', 'skipped'])
  assert.deepEqual(states({}), ['done', 'done', 'failed'])
  assert.deepEqual(
    states({
      trigger: 'rollback',
      targets: [target('first'), target('second', { status: 'failed' })],
    }),
    ['done', 'skipped', 'failed'],
  )
})

test('a build-only release never deploys and saved images need no build', () => {
  const library = { workflow: 'build_only' } as Release['spec']
  assert.equal(releaseText(release({ spec: library })), 'Built')
  assert.deepEqual(
    path({ spec: library }).map(([title]) => title),
    ['Source', 'Build'],
  )
  const saved = { workflow: 'deploy_only', runners: ['first'] }
  assert.deepEqual(path({ spec: saved as Release['spec'], commit: '' }), [
    ['Build', 'skipped', 'Saved images', 'No build needed'],
    ['Deploy', 'done', 'runner-01', ''],
  ])
})

test('machines without a report take the state of the release', () => {
  const states = (values: Partial<Release>) =>
    releaseMachines(release(values), agents).map(({ name, state }) => [
      name,
      state,
    ])
  assert.deepEqual(states({ status: 'building' }), [
    ['runner-01', 'waiting'],
    ['runner-02', 'waiting'],
  ])
  assert.deepEqual(states({ targets: [target('second')] }), [
    ['runner-02', 'done'],
  ])
})
