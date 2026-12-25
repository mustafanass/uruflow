import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  changeGroups,
  deployNote,
  groupTitle,
} from '../src/features/projects/config-changes.ts'
import type { ConfigChange } from '../src/shared/types/observation.ts'
import type { Project } from '../src/shared/types/project.ts'
import type { Agent, Container } from '../src/shared/types/runtime.ts'

const project = { name: 'shop-prod', env: 'prod' } as Project
const agents = [
  { id: 'agent-1', name: 'edge-01' },
  { id: 'agent-2', name: 'edge-02' },
] as Agent[]
const containers = [
  {
    project: 'shop-prod',
    service: 'cache',
    agent_id: 'agent-1',
    state: 'running',
  },
  {
    project: 'shop-prod',
    service: 'old',
    agent_id: 'agent-2',
    state: 'exited',
  },
] as Container[]

function lines(...changes: ConfigChange[]) {
  return changeGroups(changes, project, agents, containers).flatMap((group) =>
    group.lines.map((line) =>
      [line.title, line.name, line.text].filter(Boolean).join(' '),
    ),
  )
}

test('changes are grouped by service, with the project first', () => {
  const groups = changeGroups(
    [
      { setting: 'machine', name: 'agent-2', kind: 'added' },
      { service: 'shop-api', setting: 'port', name: '80:80', kind: 'added' },
      { service: 'shop-api', setting: 'variable', name: 'A', kind: 'edited' },
      { service: 'shop-mail', setting: 'service', kind: 'added' },
      { service: 'cache', setting: 'service', kind: 'removed' },
      { service: 'old', setting: 'service', kind: 'removed' },
    ],
    project,
    agents,
    containers,
  )
  assert.deepEqual(
    groups.map((group) => [group.names.join(), group.note, group.lines.length]),
    [
      ['Project', '', 1],
      ['api', '', 2],
      ['mail', 'new', 0],
      ['cache', 'removed, but still running', 0],
      ['old', 'removed', 0],
    ],
  )
})

test('a change reads as what it was and what it becomes', () => {
  assert.deepEqual(
    lines(
      { setting: 'image', kind: 'edited', before: 'web:1', after: 'web:2' },
      {
        setting: 'memory',
        kind: 'edited',
        before: String(512 * 1024 * 1024),
        after: String(1024 * 1024 * 1024),
      },
      { setting: 'cpu', kind: 'added', after: '0.5' },
      { setting: 'network', name: 'front', kind: 'edited', after: 'web' },
    ),
    [
      'Image web:1 → web:2',
      'Memory limit 512.0 MiB → 1.0 GiB',
      'CPU limit set to 0.5',
      'Network front default → web',
    ],
  )
})

test('protected settings only say that they changed', () => {
  assert.deepEqual(
    lines(
      { setting: 'variable', name: 'TOKEN', kind: 'edited' },
      { setting: 'command', kind: 'added' },
      { setting: 'healthcheck', kind: 'removed' },
      { setting: 'other', kind: 'edited' },
    ),
    [
      'Variable TOKEN changed',
      'Command added',
      'Health check removed',
      'Other settings changed',
    ],
  )
})

test('machines and services are called by their names', () => {
  assert.deepEqual(
    lines(
      { setting: 'builder', kind: 'edited', before: 'agent-1', after: 'gone' },
      { setting: 'machine', name: 'agent-1', kind: 'removed' },
      { setting: 'machine', name: 'agent-2', kind: 'removed' },
      { setting: 'dependency', name: 'shop-api', kind: 'added' },
    ),
    [
      'Builder edge-01 → gone',
      'Machine edge-01 removed, but its containers keep running',
      'Machine edge-02 removed',
      'Needs api added',
    ],
  )
})

test('services with the same changes are listed once', () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f']
  const changes = names.flatMap((service): ConfigChange[] => [
    { service, setting: 'branch', kind: 'edited', before: 'main', after: 'v2' },
  ])
  changes.push({ service: 'g', setting: 'branch', kind: 'removed' })
  const groups = changeGroups(changes, project, agents, containers)
  assert.deepEqual(
    groups.map((group) => groupTitle(group.names)),
    ['a, b, c and 3 more', 'g'],
  )
  assert.equal(groupTitle(names.slice(0, 4)), 'a, b, c, d')
})

test('the note says what a deploy does besides the changes', () => {
  const built = { name: 'api' }
  const image = { name: 'cache', image: 'cache:7' }
  const job = { name: 'migrate', image: 'migrate:1', mode: 'job' }
  const note = (workflow: string, ...defined: object[]) =>
    deployNote({ ...project, workflow, services: defined } as Project)
  assert.equal(
    note('build_deploy', built, job),
    'New commits are built and deployed too. Healthy services without changes keep running. Jobs run again.',
  )
  assert.equal(
    note('deploy_only', image),
    'Healthy services without changes keep running.',
  )
  assert.equal(note('build_only', built), 'New commits are built too.')
  assert.equal(note('deploy_only', job), 'Jobs run again.')
  assert.equal(
    deployNote({ ...project, services: [built] } as Project, 'undeployed'),
    '',
  )
})
