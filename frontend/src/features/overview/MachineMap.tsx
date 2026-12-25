import { useSearchParams } from 'react-router-dom'

import type { Snapshot } from '@/shared/types'
import { EmptyState } from '@/shared/ui'

import { AttentionQueue } from './AttentionQueue'
import { IdleMachines } from './IdleMachines'
import {
  isSmall,
  type Machine,
  machineMap,
  matchesFilter,
  type MachineProject,
  type ProjectFilter,
} from './machine-map'
import { MachineSection } from './MachineSection'

const filters: { value: ProjectFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'undeployed', label: 'Not deployed' },
]

export function MachineMap({ snapshot }: { snapshot: Snapshot }) {
  const [params, setParams] = useSearchParams()
  const requested = params.get('show')
  const filter =
    filters.find((option) => option.value === requested)?.value || 'all'
  const environments = new Set(snapshot.projects.map((project) => project.env))

  function update(key: string, value: string | null) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function matches(entry: MachineProject) {
    return matchesFilter(entry.state, entry.config, filter)
  }

  function matchCount(value: ProjectFilter) {
    return snapshot.projects.filter((project) =>
      matchesFilter(
        snapshot.project_states[project.name],
        snapshot.config_states[project.name],
        value,
      ),
    ).length
  }

  const machines = machineMap(snapshot)
  const visible =
    filter === 'all'
      ? machines
      : machines
          .map((machine) => ({
            ...machine,
            projects: machine.projects.filter(matches),
          }))
          .filter((machine) => machine.projects.length > 0)
  const busy = visible.filter((machine) => machine.projects.length > 0)
  const idle = visible.filter((machine) => !machine.projects.length)
  const pairSmall = busy.filter(isSmall).length > 1

  function isRunner(machine: Machine) {
    return !!machine.agent?.roles.includes('runner')
  }

  return (
    <>
      <div className="machine-toolbar">
        <AttentionQueue />
        {snapshot.projects.length > 0 && (
          <div className="segmented" role="group" aria-label="Show projects">
            {filters.map((option) => (
              <button
                key={option.value}
                className={option.value === filter ? 'selected' : ''}
                aria-pressed={option.value === filter}
                onClick={() =>
                  update('show', option.value === 'all' ? null : option.value)
                }
              >
                {option.label}
                <span>{matchCount(option.value)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="machines">
        {busy.map((machine) => (
          <MachineSection
            key={machine.agent?.id || 'unplaced'}
            machine={machine}
            wide={!pairSmall || !isSmall(machine)}
            showEnvironment={environments.size > 1}
          />
        ))}
      </div>
      <IdleMachines
        title="Builders"
        machines={idle.filter((machine) => !isRunner(machine))}
      />
      <IdleMachines title="No projects yet" machines={idle.filter(isRunner)} />
      {!visible.length && (
        <EmptyState
          title={
            filter === 'undeployed'
              ? 'Every project is deployed'
              : 'No project needs attention'
          }
          action={
            <button className="button" onClick={() => update('show', null)}>
              Show all projects
            </button>
          }
        />
      )}
    </>
  )
}
