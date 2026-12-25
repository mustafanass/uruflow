import {
  Agent,
  Container,
  Metrics,
  Project,
  Release,
  ServiceCheck,
} from '@/shared/types'

export interface Alert {
  project?: string
  resolved?: boolean
  resolved_at?: string
  id: string
  agent_id: string
  agent_name: string
  type: string
  severity: string
  message: string
  created_at: string
}
export interface Activity {
  sequence: number
  time: string
  kind: string
  level: string
  operation: string
  source: string
  message: string
}
interface EmptyPlacement {
  service: string
  agent_id: string
  state: string
}
export type ConfigState = 'deployed' | 'changed' | 'undeployed' | 'unknown'
type ChangeKind = 'added' | 'removed' | 'edited'
export interface ConfigChange {
  service?: string
  setting: string
  name?: string
  kind: ChangeKind
  before?: string
  after?: string
}
export interface ConfigChanges {
  state: ConfigState
  changes: ConfigChange[]
}
export interface Snapshot {
  at: string
  server_name: string
  version: string
  host: Metrics
  agents: Agent[]
  projects: Project[]
  containers: Container[]
  releases: Release[]
  alerts: Alert[]
  activity: Activity[]
  problems: string[]
  registry: string
  registry_address: string
  empty_placements: Record<string, EmptyPlacement[]>
  project_states: Record<string, string>
  config_states: Record<string, ConfigState>
  checks: ServiceCheck[]
}
export interface Sample {
  at: number
  cpu: number | null
  memory: number | null
  rx?: number
  tx?: number
}
