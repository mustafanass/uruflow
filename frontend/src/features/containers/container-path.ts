import { segment } from '@/shared/api'
import type { Container } from '@/shared/types'

export function containerPath({ agent_id, id }: Container) {
  return '/containers/' + segment(agent_id) + '/' + segment(id)
}
