import type { Release } from '@/shared/types'

import { releaseMachines, type StepState } from './release-summary'

const tones: Record<StepState, string> = {
  done: 'good',
  running: 'warn',
  failed: 'bad',
  waiting: 'neutral',
  skipped: 'neutral',
}
const shownMachines = 8

export function MachineMarks({ release }: { release: Release }) {
  const machines = releaseMachines(release, [])
  const total = machines.length || release.runner_count || 0
  if (!total) {
    return <span className="muted">—</span>
  }
  const done = machines.filter((machine) => machine.state === 'done').length
  return (
    <div className="machine-marks">
      {machines.slice(0, shownMachines).map((machine) => (
        <i
          key={machine.id}
          className={'tone-' + tones[machine.state]}
          title={machine.name}
        />
      ))}
      {machines.length ? <span>{`${done} / ${total}`}</span> : total}
    </div>
  )
}
