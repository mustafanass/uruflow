import type { Agent } from '@/shared/types'

export function AgentRoles({ agent }: { agent: Agent }) {
  return (
    <div className="tag-list">
      {agent.roles.map((role) => (
        <span className="tag" key={role}>
          {role}
        </span>
      ))}
    </div>
  )
}
