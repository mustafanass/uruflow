import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  dependents,
  failureDetail,
  projectLabel,
  workloadNote,
} from '../src/features/containers/workload.ts'
import {
  isSmall,
  machineMap,
  matchesFilter,
  tileNote,
} from '../src/features/overview/machine-map.ts'
import type { Machine } from '../src/features/overview/machine-map.ts'
import {
  groupWorkloads,
  projectStatement,
} from '../src/features/projects/project-summary.ts'
import type { ConfigState, Snapshot } from '../src/shared/types/observation.ts'
import type { Project } from '../src/shared/types/project.ts'
import type { Container } from '../src/shared/types/runtime.ts'

const now = new Date().toISOString()

function agent(id: string, status = 'online') {
  return {
    id,
    name: id,
    status,
    roles: ['runner'],
    metrics: { collected_at: now, metrics_sec: 10, memory_total: 1000 },
  }
}

function container(project: string, service: string, values = {}) {
  return {
    id: project + '-' + service,
    agent_id: 'runner',
    project,
    service,
    state: 'running',
    health: 'healthy',
    observed_at: now,
    stats_available: true,
    memory_usage: 250,
    memory_limit: 0,
    ...values,
  } as Container
}

function project(name: string, services: string[], values = {}) {
  return {
    name,
    env: 'prod',
    builder: 'builder',
    runners: ['runner'],
    services: services.map((service) => ({ name: service })),
    ...values,
  } as Project
}

function snapshot(
  projects: Project[],
  containers: Container[],
  states: Record<string, string> = {},
  configs: Record<string, ConfigState> = {},
) {
  const emptyPlacements: Record<string, unknown> = {}
  const projectStates: Record<string, string> = {}
  const configStates: Record<string, ConfigState> = {}
  for (const entry of projects) {
    emptyPlacements[entry.name] = (entry.services || []).map((service) => ({
      service: service.name,
      agent_id: 'runner',
      state: 'missing',
    }))
    projectStates[entry.name] = states[entry.name] || 'running'
    configStates[entry.name] = configs[entry.name] || 'deployed'
  }
  return {
    agents: [agent('builder'), agent('runner')],
    projects,
    containers,
    releases: [],
    empty_placements: emptyPlacements,
    project_states: projectStates,
    config_states: configStates,
    checks: [],
  } as unknown as Snapshot
}

function onMachine(machines: Machine[], id: string) {
  const machine = machines.find((candidate) => candidate.agent?.id === id)
  assert.ok(machine)
  return machine
}

test('machines hold their projects, with problems first and empty machines last', () => {
  const projects = [
    project('alpha', ['api']),
    project('beta', ['api']),
    project('gamma', ['api']),
  ]
  const machines = machineMap(
    snapshot(
      projects,
      projects.map((entry) => container(entry.name, 'api')),
      { gamma: 'degraded' },
      { beta: 'changed' },
    ),
  )
  assert.deepEqual(
    machines.map((machine) => machine.agent?.id),
    ['runner', 'builder'],
  )
  assert.deepEqual(
    machines[0].projects.map((entry) => entry.project.name),
    ['gamma', 'beta', 'alpha'],
  )
})

test('memory uses the container limit, or the whole machine when there is no limit', () => {
  const machines = machineMap(
    snapshot(
      [project('shop', ['api', 'worker', 'silent'])],
      [
        container('shop', 'api'),
        container('shop', 'worker', { memory_limit: 500 }),
        container('shop', 'silent', { stats_available: false }),
      ],
    ),
  )
  const shares = onMachine(machines, 'runner').projects[0].workloads.map(
    (workload) => workload.memoryShare,
  )
  assert.deepEqual(shares, [25, 50, null])
})

test('a crashed service is named and a missing one keeps its block', () => {
  const crashed = container('shop', 'worker', {
    state: 'exited',
    health: '',
    details: { exit_code: 137, oom_killed: false },
  })
  const entry = onMachine(
    machineMap(
      snapshot(
        [project('shop', ['api', 'worker'])],
        [container('shop', 'api'), crashed],
        { shop: 'degraded' },
      ),
    ),
    'runner',
  ).projects[0]
  assert.deepEqual(tileNote(entry), {
    subject: 'worker',
    text: 'exited',
    tone: 'bad',
  })
  assert.equal(workloadNote(entry.workloads[1]), 'exited, code 137')

  const missing = onMachine(
    machineMap(
      snapshot(
        [project('shop', ['api', 'worker'])],
        [container('shop', 'api')],
        { shop: 'degraded' },
      ),
    ),
    'runner',
  ).projects[0]
  assert.equal(missing.workloads.length, 2)
  assert.equal(missing.workloads[1].state, 'missing')
  assert.equal(tileNote(missing)?.subject, 'worker')
})

test('a note keeps the distinct part of a long service name', () => {
  const entry = onMachine(
    machineMap(
      snapshot(
        [project('shop-prod', ['shop-api', 'shop-worker'])],
        [
          container('shop-prod', 'shop-api'),
          container('shop-prod', 'shop-worker', { state: 'exited' }),
        ],
        { 'shop-prod': 'degraded' },
      ),
    ),
    'runner',
  ).projects[0]
  assert.equal(tileNote(entry)?.subject, 'worker')
  assert.equal(entry.workloads[1].service, 'shop-worker')
})

test('a disconnected machine reports nothing instead of old health', () => {
  const value = snapshot(
    [project('shop', ['api'])],
    [container('shop', 'api')],
    { shop: 'unknown' },
  )
  value.agents[1].status = 'offline'
  const entry = onMachine(machineMap(value), 'runner').projects[0]
  assert.equal(entry.workloads[0].state, 'unknown')
  assert.equal(entry.workloads[0].memoryShare, null)
  assert.equal(tileNote(entry)?.text, 'Not reporting')
})

test('containers outside the current configuration stay visible', () => {
  const machines = machineMap(
    snapshot(
      [project('shop', ['api'])],
      [
        container('shop', 'api'),
        container('shop', 'removed'),
        container('shop', 'api', { id: 'moved', agent_id: 'builder' }),
        container('deleted', 'api'),
      ],
    ),
  )
  const runner = onMachine(machines, 'runner')
  assert.equal(
    workloadNote(runner.projects[0].workloads[1]),
    'Not in current config',
  )
  assert.equal(runner.otherContainers, 1)
  const builder = onMachine(machines, 'builder')
  assert.equal(builder.projects[0].workloads[0].configured, false)
})

test('projects without a known machine are kept and listed once', () => {
  const machines = machineMap(
    snapshot(
      [project('lost', ['api'], { runners: ['gone', 'also-gone'] })],
      [],
      { lost: 'unknown' },
    ),
  )
  const unplaced = machines.find((machine) => !machine.agent)
  assert.equal(unplaced?.projects.length, 1)
  assert.equal(unplaced?.projects[0].workloads.length, 2)
})

test('a build-only project belongs to its builder', () => {
  const machines = machineMap(
    snapshot(
      [project('library', ['api'], { workflow: 'build_only', runners: [] })],
      [],
      { library: 'built' },
    ),
  )
  const entry = onMachine(machines, 'builder').projects[0]
  assert.equal(entry.project.name, 'library')
  assert.equal(tileNote(entry)?.text, 'Built')
})

test('notes put a running release and failures before undeployed changes', () => {
  const note = (state: string, config: ConfigState) =>
    tileNote(
      onMachine(
        machineMap(
          snapshot(
            [project('shop', ['api'])],
            [container('shop', 'api')],
            { shop: state },
            { shop: config },
          ),
        ),
        'runner',
      ).projects[0],
    )?.text
  assert.equal(note('running', 'deployed'), undefined)
  assert.equal(note('running', 'unknown'), undefined)
  assert.equal(note('running', 'changed'), 'Changes not deployed')
  assert.equal(note('deploying', 'changed'), 'Deploying')
  assert.equal(note('degraded', 'changed'), 'Changes not deployed')
  assert.equal(note('undeployed', 'undeployed'), 'Never deployed')
})

test('filters separate problems from changes that still need a deploy', () => {
  assert.equal(matchesFilter('degraded', 'deployed', 'attention'), true)
  assert.equal(matchesFilter('unknown', 'deployed', 'attention'), true)
  assert.equal(matchesFilter('running', 'changed', 'attention'), false)
  assert.equal(matchesFilter('running', 'changed', 'undeployed'), true)
  assert.equal(matchesFilter('undeployed', 'undeployed', 'undeployed'), true)
  assert.equal(matchesFilter('running', 'unknown', 'undeployed'), false)
  assert.equal(matchesFilter('running', 'deployed', 'all'), true)
})

test('a large project lists failing services first and keeps every other one', () => {
  const names = Array.from({ length: 18 }, (_, index) => 'service-' + index)
  const entry = onMachine(
    machineMap(
      snapshot(
        [project('shop', names)],
        names.map((name) =>
          container('shop', name, {
            health: name === 'service-9' ? 'unhealthy' : 'healthy',
            state: name === 'service-14' ? 'exited' : 'running',
          }),
        ),
        { shop: 'degraded' },
      ),
    ),
    'runner',
  ).projects[0]
  const { failing, steady } = groupWorkloads(entry)
  assert.deepEqual(
    failing.map((workload) => workload.service),
    ['service-9', 'service-14'],
  )
  assert.equal(steady.length, 16)
  assert.equal(tileNote(entry)?.text, '2 services not ready')
  assert.deepEqual(projectStatement(entry), {
    text: '2 of 18 services are down',
    tone: 'bad',
  })
})

test('lost observations and undeployed services are not listed as failures', () => {
  const lost = snapshot([project('shop', ['api'])], [container('shop', 'api')])
  lost.agents[1].status = 'offline'
  const silent = onMachine(machineMap(lost), 'runner').projects[0]
  assert.equal(groupWorkloads(silent).failing.length, 0)
  assert.equal(projectStatement(silent).text, 'Not reporting')

  const planned = snapshot(
    [project('shop', ['api'])],
    [],
    { shop: 'undeployed' },
    { shop: 'undeployed' },
  )
  planned.empty_placements.shop[0].state = 'undeployed'
  const waiting = onMachine(machineMap(planned), 'runner').projects[0]
  assert.equal(groupWorkloads(waiting).failing.length, 0)
  assert.equal(workloadNote(waiting.workloads[0]), 'Not deployed')
  assert.equal(projectStatement(waiting).text, 'Never deployed')
})

test('one sentence says how an opened project is doing', () => {
  const statement = (
    containers: Container[],
    state = 'running',
    config: ConfigState = 'deployed',
    services = ['api', 'worker', 'migrate'],
  ) => {
    const definitions = services.map((name) => ({
      name,
      mode: name === 'migrate' ? 'job' : 'service',
    }))
    const shop = project('shop', [], { services: definitions })
    const value = snapshot(
      [shop],
      containers,
      { shop: state },
      { shop: config },
    )
    return projectStatement(onMachine(machineMap(value), 'runner').projects[0])
      .text
  }
  const api = container('shop', 'api')
  const worker = container('shop', 'worker')
  const job = container('shop', 'migrate', {
    state: 'exited',
    details: { exit_code: 0 },
  })
  const restarting = container('shop', 'worker', { state: 'restarting' })
  assert.equal(statement([api, worker, job]), '2 services running, 1 job done')
  assert.equal(
    statement([api, worker], 'running', 'deployed', ['api', 'worker']),
    'Both services are running',
  )
  assert.equal(statement([api], 'running', 'deployed', ['api']), 'Running')
  assert.equal(
    statement([api, restarting, job], 'degraded'),
    '1 of 3 services is not ready',
  )
  assert.equal(
    statement([api, worker, job], 'running', 'changed'),
    'Running, with saved changes to deploy',
  )
  assert.equal(statement([api, worker, job], 'deploying'), 'Deploying')
})

test('a machine points to the other one that has the problem', () => {
  const shop = project('shop', ['api'], { runners: ['runner', 'builder'] })
  const spread = (state: string) =>
    machineMap(
      snapshot(
        [shop],
        [
          container('shop', 'api'),
          container('shop', 'api', { agent_id: 'builder', state }),
        ],
        { shop: state === 'running' ? 'running' : 'degraded' },
      ),
    )
  const [healthy] = onMachine(spread('exited'), 'runner').projects
  const [broken] = onMachine(spread('exited'), 'builder').projects
  assert.equal(tileNote(healthy)?.text, 'Problem elsewhere')
  assert.equal(
    projectStatement(healthy).text,
    'Running here, with a problem on another machine',
  )
  assert.equal(tileNote(broken)?.text, 'exited')
  assert.equal(projectStatement(broken).text, '1 of 1 service is down')
  assert.equal(
    tileNote(onMachine(spread('running'), 'runner').projects[0]),
    null,
  )
})

test('a failing service explains why and who needs it', () => {
  const shop = project('shop-prod', [])
  shop.services = [
    { name: 'shop-db' },
    {
      name: 'shop-api',
      depends_on: [{ service: 'shop-db', condition: 'healthy' }],
    },
    {
      name: 'shop-worker',
      depends_on: [{ service: 'shop-api', condition: 'healthy' }],
    },
  ]
  assert.deepEqual(dependents('shop-db', shop), ['api'])
  assert.deepEqual(dependents('shop-worker', shop), [])

  const entry = onMachine(
    machineMap(
      snapshot(
        [shop],
        [
          container('shop-prod', 'shop-db', {
            health: 'unhealthy',
            details: {
              probes: [
                { exit_code: 1, output: 'starting' },
                { exit_code: 1, output: '\nconnection refused\nretrying' },
                { exit_code: 0, output: 'ok' },
              ],
            },
          }),
          container('shop-prod', 'shop-api', {
            state: 'exited',
            details: { exit_code: 1, error: 'port is already allocated' },
          }),
          container('shop-prod', 'shop-worker', {
            state: 'restarting',
            restart_count: 14,
          }),
        ],
        { 'shop-prod': 'degraded' },
      ),
    ),
    'runner',
  ).projects[0]
  assert.deepEqual(entry.workloads.map(failureDetail), [
    'connection refused',
    'port is already allocated',
    '',
  ])
  assert.equal(workloadNote(entry.workloads[2]), 'restarted 14 times')
})

test('machines with problems lead, and working builders come before idle ones', () => {
  const value = snapshot(
    [
      project('calm', ['api']),
      project('broken', ['api'], { runners: ['second'] }),
    ],
    [
      container('calm', 'api'),
      container('broken', 'api', { agent_id: 'second', state: 'exited' }),
    ],
    { broken: 'degraded' },
  )
  value.agents.push(
    agent('second') as (typeof value.agents)[number],
    agent('busy-builder') as (typeof value.agents)[number],
    agent('lost-builder', 'offline') as (typeof value.agents)[number],
  )
  value.releases = [
    { project: 'calm', status: 'building', builder: 'busy-builder' },
    { project: 'broken', status: 'succeeded', builder: 'builder' },
  ] as typeof value.releases
  const machines = machineMap(value)
  assert.deepEqual(
    machines.map((machine) => machine.agent?.id),
    ['second', 'runner', 'lost-builder', 'busy-builder', 'builder'],
  )
  assert.deepEqual(
    onMachine(machines, 'busy-builder').building.map((entry) => entry.name),
    ['calm'],
  )
  assert.equal(onMachine(machines, 'builder').building.length, 0)
})

test('only machines with a few small projects share a row', () => {
  const machineWith = (projects: Project[]) =>
    onMachine(machineMap(snapshot(projects, [])), 'runner')
  const large = Array.from({ length: 15 }, (_, index) => 'service-' + index)
  assert.equal(isSmall(machineWith([project('shop', ['api'])])), true)
  assert.equal(isSmall(machineWith([project('shop', large)])), false)
  assert.equal(
    isSmall(
      machineWith([
        project('one', ['api']),
        project('two', ['api']),
        project('three', ['api']),
      ]),
    ),
    false,
  )
})

test('project labels drop only their own environment suffix', () => {
  assert.equal(projectLabel(project('shop-prod', [])), 'shop')
  assert.equal(projectLabel(project('shop-prod', [], { env: '' })), 'shop-prod')
  assert.equal(projectLabel(project('shop', [])), 'shop')
})
