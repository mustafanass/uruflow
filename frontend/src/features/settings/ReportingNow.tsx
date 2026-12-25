import { Server, ServerOff } from 'lucide-react'
import { Link } from 'react-router-dom'

import { segment } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import type { AgentReporting } from '@/shared/types'
import { Panel, SettingRow } from '@/shared/ui'
import { count } from '@/shared/utils'

import {
  agentReports,
  type AgentReports,
  followsSetting,
  isConnected,
} from './agent-reports'

const namesShown = 3

export function ReportingNow({ settings }: { settings: AgentReporting }) {
  const { snapshot } = useWorkspace()
  const agents = snapshot?.agents || []
  if (!agents.length) {
    return null
  }
  return (
    <Panel title="Agents now">
      <div className="setting-rows">
        {agentReports(agents).map((reports) => (
          <SettingRow
            key={reports.title}
            icon={isConnected(reports) ? Server : ServerOff}
            title={reports.title}
            detail={reportsDetail(reports, settings)}
          >
            <AgentNames reports={reports} />
          </SettingRow>
        ))}
      </div>
    </Panel>
  )
}

function AgentNames({ reports: { agents } }: { reports: AgentReports }) {
  if (agents.length > namesShown) {
    return <Link to="/agents">{count(agents.length, 'agent')}</Link>
  }
  return agents.map((agent) => (
    <Link key={agent.id} to={'/agents/' + segment(agent.id)}>
      {agent.name}
    </Link>
  ))
}

function reportsDetail(
  reports: AgentReports,
  { managed, metrics_sec, since }: AgentReporting,
) {
  if (!managed) {
    return ''
  }
  if (!isConnected(reports)) {
    return 'The new values apply on reconnect.'
  }
  return followsSetting(reports, metrics_sec)
    ? ''
    : `Updates with the next report. Agents before ${since} keep their own value.`
}
