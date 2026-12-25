import { Link } from 'react-router-dom'

import { Check, Clock, Minus, X } from 'lucide-react'

import { segment } from '@/shared/api'
import type { Agent, Release } from '@/shared/types'
import { LoadingIndicator } from '@/shared/ui'

import {
  type ReleaseStep,
  releaseSteps,
  type StepState,
} from './release-summary'
import { StepBadge } from './StepBadge'

export function ReleasePath({
  release,
  agents,
}: {
  release: Release
  agents: Agent[]
}) {
  return (
    <ol className="release-path" aria-label="Steps of this release">
      {releaseSteps(release, agents).map((step) => (
        <li key={step.title} className={'is-' + step.state}>
          <span className="release-path-mark">
            <StepIcon state={step.state} />
          </span>
          <div>
            <h2>
              {step.title}
              {step.state !== 'done' && <StepBadge state={step.state} />}
            </h2>
            <StepName step={step} />
            {step.detail && <span>{step.detail}</span>}
          </div>
        </li>
      ))}
    </ol>
  )
}

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case 'done':
      return <Check size={19} aria-hidden="true" />
    case 'failed':
      return <X size={19} aria-hidden="true" />
    case 'running':
      return <LoadingIndicator small />
    case 'waiting':
      return <Clock size={17} aria-hidden="true" />
    case 'skipped':
      return <Minus size={19} aria-hidden="true" />
  }
}

function StepName({ step: { name, agentID } }: { step: ReleaseStep }) {
  if (!agentID) {
    return <strong>{name}</strong>
  }
  return (
    <Link to={'/agents/' + segment(agentID)}>
      <strong>{name}</strong>
    </Link>
  )
}
