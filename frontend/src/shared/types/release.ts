import { Project } from '@/shared/types'

type ReleaseStatus =
  'pending' | 'building' | 'releasing' | 'succeeded' | 'failed' | 'skipped'
export type ReleaseTrigger = 'manual' | 'webhook' | 'rollback'
export interface ReleaseTarget {
  containers?: Record<string, string>
  agent_id: string
  agent_name: string
  status: ReleaseStatus
  message?: string
  ended_at?: string
}
export interface Release {
  artifacts_expired?: boolean
  id: string
  project: string
  status: ReleaseStatus
  trigger: ReleaseTrigger
  builder: string
  builder_name: string
  branch?: string
  commit: string
  commits?: Record<string, string>
  image: string
  images?: Record<string, string>
  digest: string
  message?: string
  started_at: string
  ended_at?: string
  duration: number
  targets?: ReleaseTarget[]
  spec?: Project
  workflow?: string
  runner_count?: number
}
export interface Image {
  repository: string
  tag: string
  digest: string
  size: number
  size_known: boolean
  created_at: string
}

export interface ImageCatalog {
  images: Image[]
  sampled_at: string
  refreshing: boolean
  partial: boolean
  error?: string
}
