type CheckStatus = 'pending' | 'up' | 'down'
type CheckOutcome = 'passed' | 'failed' | 'not_running'

export interface ServiceCheck {
  agent_id: string
  project: string
  service: string
  status: CheckStatus
  since: string
  outcome: CheckOutcome
  checked_at: string
  latency_ms: number
  error?: string
}
export interface CheckSlot {
  start: string
  passed: number
  failed: number
  average_ms: number
  slowest_ms: number
}
export interface CheckFailure {
  from: string
  until: string
  checks: number
  error: string
}
export interface CheckHistory {
  slot_seconds: number
  slots: CheckSlot[]
  failures: CheckFailure[]
}
