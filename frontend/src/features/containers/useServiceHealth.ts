import { useEffect, useRef } from 'react'

import { segment } from '@/shared/api'
import { useLoad } from '@/shared/hooks'
import type { CheckHistory, Container } from '@/shared/types'

import type { HealthRange } from './health'

export function useServiceHealth(
  { agent_id, project, service = '' }: Container,
  range: HealthRange,
  checkedAt: string | undefined,
) {
  const query = new URLSearchParams({ agent: agent_id, service, range })
  const { data, error, reload } = useLoad<CheckHistory>(
    `/api/projects/${segment(project)}/health?${query}`,
  )
  const shown = useRef(checkedAt)
  useEffect(() => {
    if (shown.current !== checkedAt) {
      shown.current = checkedAt
      reload()
    }
  }, [checkedAt, reload])
  return { data, error }
}
