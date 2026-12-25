import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowUpRight, CheckCheck } from 'lucide-react'
import { useWorkspace } from '@/shared/hooks'
import { count, isOnline } from '@/shared/utils'
import { needsAttention } from '../projects/project-summary'

export function AttentionQueue() {
  const { snapshot, fleetAccess, stale, connection } = useWorkspace()
  if (!snapshot) return null
  const offline = snapshot.agents.filter((agent) => !isOnline(agent)).length
  const affected = snapshot.projects.some((project) =>
    needsAttention(snapshot.project_states[project.name]),
  )
  const issues = [
    ...(snapshot.alerts.length
      ? [
          {
            text: count(snapshot.alerts.length, 'active alert'),
            to: '/?alerts=open',
          },
        ]
      : []),
    ...(offline
      ? [{ text: count(offline, 'disconnected agent'), to: '/agents' }]
      : []),
    ...(snapshot.problems.length
      ? [
          {
            text: count(snapshot.problems.length, 'configuration issue'),
            to: '/projects',
          },
        ]
      : []),
    ...(fleetAccess && snapshot.registry === 'unavailable'
      ? [{ text: 'Registry unavailable', to: '/settings/registry' }]
      : []),
  ]
  if (!issues.length)
    return snapshot.agents.length &&
      !affected &&
      !stale &&
      connection === 'live' ? (
      <div className="attention-clear">
        <CheckCheck size={16} aria-hidden="true" />
        <span>No active issues</span>
      </div>
    ) : null
  return (
    <section className="attention-strip" aria-label="Needs attention">
      <AlertTriangle size={17} aria-hidden="true" />
      <div>
        {issues.map((issue) => (
          <Link key={issue.to + issue.text} to={issue.to}>
            {issue.text}
            <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  )
}
