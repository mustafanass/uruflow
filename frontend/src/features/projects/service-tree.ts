import { type ProjectService, servicePriority } from './project-service.ts'

const listedAlone = 8

export interface ServiceBranch {
  service: ProjectService
  branches: ServiceBranch[]
}

export interface ServiceTree {
  branches: ServiceBranch[]
  tiles: ProjectService[]
}

export function serviceTree(found: Map<string, ProjectService>): ServiceTree {
  const order = startOrder(found)
  const branches = new Map<string, ServiceBranch>()
  for (const service of found.values()) {
    branches.set(service.name, { service, branches: [] })
  }

  const connected: ServiceBranch[] = []
  const alone: ServiceBranch[] = []
  for (const branch of branches.values()) {
    const { service } = branch
    const parent = lastNeeded(service, order)
    if (parent) {
      branches.get(parent)?.branches.push(branch)
    } else if (service.neededBy.length) {
      connected.push(branch)
    } else {
      alone.push(branch)
    }
  }

  for (const branch of branches.values()) {
    branch.branches.sort(compareBranches)
  }
  connected.sort(compareBranches)
  alone.sort(compareBranches)
  if (alone.length > listedAlone) {
    return {
      branches: connected,
      tiles: alone.map((branch) => branch.service),
    }
  }
  return {
    branches: [...connected, ...alone].sort(comparePriority),
    tiles: [],
  }
}

function startOrder(found: Map<string, ProjectService>) {
  const order = new Map<string, number>()
  const visiting = new Set<string>()

  function visit(service: ProjectService): number {
    const known = order.get(service.name)
    if (known !== undefined || visiting.has(service.name)) {
      return known || 0
    }
    visiting.add(service.name)
    let step = 0
    for (const name of service.needs) {
      const needed = found.get(name)
      if (needed) {
        step = Math.max(step, visit(needed) + 1)
      }
    }
    order.set(service.name, step)
    return step
  }

  for (const service of found.values()) {
    visit(service)
  }
  return order
}

function lastNeeded(service: ProjectService, order: Map<string, number>) {
  const own = order.get(service.name) || 0
  let last = ''
  let lastStep = -1
  for (const name of [...service.needs].sort()) {
    const step = order.get(name) || 0
    if (step < own && step > lastStep) {
      last = name
      lastStep = step
    }
  }
  return last
}

function compareBranches(first: ServiceBranch, second: ServiceBranch) {
  return (
    comparePriority(first, second) ||
    first.service.label.localeCompare(second.service.label)
  )
}

function comparePriority(first: ServiceBranch, second: ServiceBranch) {
  return branchPriority(first) - branchPriority(second)
}

function branchPriority({ service, branches }: ServiceBranch): number {
  return Math.min(servicePriority(service), ...branches.map(branchPriority))
}
