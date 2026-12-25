import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Workload } from '../src/features/containers/workload.ts'
import {
  type ProjectService,
  projectServices,
  serviceKind,
  serviceNote,
} from '../src/features/projects/project-service.ts'
import type { ProjectSummary } from '../src/features/projects/project-summary.ts'
import {
  type ServiceBranch,
  serviceTree,
} from '../src/features/projects/service-tree.ts'
import type { Project, Service } from '../src/shared/types/project.ts'

function workload(service: string, state = 'healthy', agentID = 'first') {
  return {
    key: agentID + '/' + service,
    project: 'shop-prod',
    service,
    agentID,
    state,
    configured: true,
    measured: false,
    memoryShare: null,
  } as Workload
}

function tree(
  needs: Record<string, string[]>,
  workloads: Workload[] = Object.keys(needs).map((name) => workload(name)),
) {
  const project = {
    name: 'shop-prod',
    env: 'prod',
    services: Object.entries(needs).map(([name, dependencies]) => ({
      name,
      depends_on: dependencies.map((service) => ({
        service,
        condition: 'healthy',
      })),
    })),
  } as Project
  return serviceTree(projectServices({ project, workloads } as ProjectSummary))
}

function outline(branches: ServiceBranch[], depth = 0): string[] {
  const lines: string[] = []
  for (const branch of branches) {
    lines.push('-'.repeat(depth) + branch.service.name)
    lines.push(...outline(branch.branches, depth + 1))
  }
  return lines
}

function service(values: Partial<ProjectService>) {
  return {
    name: 'api',
    label: 'api',
    workloads: [],
    needs: [],
    neededBy: [],
    ...values,
  } as ProjectService
}

const shop = {
  database: [],
  cache: [],
  migrate: ['database'],
  api: ['database', 'cache', 'migrate'],
  worker: ['database'],
  web: ['api'],
  proxy: ['web', 'api'],
  mailer: [],
}

test('a service stands under the last one it waits for', () => {
  assert.deepEqual(outline(tree(shop).branches), [
    'cache',
    'database',
    '-migrate',
    '--api',
    '---web',
    '----proxy',
    '-worker',
    'mailer',
  ])
})

test('every service appears once, with everything it needs', () => {
  const { branches, tiles } = tree(shop)
  const names = outline(branches).map((line) => line.replace(/^-+/, ''))
  assert.deepEqual(names.sort(), Object.keys(shop).sort())
  assert.deepEqual(tiles, [])
  const migrate = branches[1].branches[0]
  const api = migrate.branches[0].service
  assert.deepEqual(api.needs, ['database', 'cache', 'migrate'])
  assert.deepEqual(api.neededBy, ['web', 'proxy'])
})

test('a problem brings its whole branch to the top', () => {
  const states = Object.keys(shop).map((name) =>
    workload(name, name === 'worker' ? 'exited' : 'healthy'),
  )
  assert.deepEqual(outline(tree(shop, states).branches).slice(0, 3), [
    'database',
    '-worker',
    '-migrate',
  ])
  const alone = tree({ api: [], web: ['api'], mailer: [] }, [
    workload('api'),
    workload('web'),
    workload('mailer', 'restarting'),
  ])
  assert.deepEqual(outline(alone.branches), ['mailer', 'api', '-web'])
})

test('many services on their own become tiles, problems first', () => {
  const many: Record<string, string[]> = { core: [], portal: ['core'] }
  for (let position = 1; position <= 9; position++) {
    many['worker-' + position] = []
  }
  const states = Object.keys(many).map((name) =>
    workload(name, name === 'worker-5' ? 'exited' : 'healthy'),
  )
  const { branches, tiles } = tree(many, states)
  assert.deepEqual(outline(branches), ['core', '-portal'])
  assert.equal(tiles.length, 9)
  assert.equal(tiles[0].name, 'worker-5')
  assert.equal(tiles[1].name, 'worker-1')
})

test('unknown and circular dependencies lose no service', () => {
  assert.deepEqual(outline(tree({ api: ['gone'] }).branches), ['api'])
  const circular = tree({ first: ['second'], second: ['first'], api: [] })
  assert.equal(outline(circular.branches).length, 3)
})

test('containers that left the configuration are kept', () => {
  const { branches } = tree({ api: [] }, [
    workload('api'),
    { ...workload('old'), configured: false },
  ])
  assert.deepEqual(outline(branches), ['old', 'api'])
})

test('a service says only what needs attention', () => {
  const note = (workloads: Workload[], state = 'running') =>
    serviceNote(service({ workloads }), state)
  assert.equal(note([workload('api')]), null)
  assert.deepEqual(note([workload('api', 'unhealthy')]), {
    text: 'unhealthy',
    tone: 'bad',
  })
  assert.deepEqual(
    note([
      workload('api'),
      workload('api', 'restarting', 'second'),
      workload('api', 'exited', 'third'),
    ]),
    { text: '2 of 3 not ready', tone: 'bad' },
  )
  assert.equal(note([workload('api', 'undeployed')])?.text, 'Not deployed')
  assert.equal(note([], 'built')?.text, 'Built')
  assert.equal(note([])?.text, 'Not running anywhere')
})

test('a service says what it is', () => {
  const kind = (definition: Partial<Service>, project = {} as Project) =>
    serviceKind(service({ definition: definition as Service }), project)
  assert.equal(
    kind({ git_url: 'https://user:key@git.example/lab/shop.git' }),
    'Built from lab/shop',
  )
  assert.equal(
    kind({ git_url: 'git@git.example:lab/shop.git', mode: 'job' }),
    'Job built from lab/shop',
  )
  assert.equal(
    kind({ dockerfile: 'worker.Dockerfile' }, {
      git_url: 'https://git.example/lab/shop',
    } as Project),
    'Built from lab/shop, worker.Dockerfile',
  )
  assert.equal(
    kind({ image: 'registry.example/cache:7@sha256:' + 'a'.repeat(64) }),
    'Image registry.example/cache:7',
  )
  assert.equal(kind({ image: 'tool:1', mode: 'job' }), 'Job from image tool:1')
  assert.equal(kind({}), '')
  assert.equal(serviceKind(service({}), {} as Project), '')
})
