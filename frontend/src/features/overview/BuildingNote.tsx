import type { Project } from '@/shared/types'
import { count } from '@/shared/utils'

import { projectLabel } from '../containers/workload'

export function BuildingNote({ projects }: { projects: Project[] }) {
  if (!projects.length) {
    return null
  }
  const names = projects.map(projectLabel)
  return (
    <span className="building-note" title={names.join(', ')}>
      Building {names.length === 1 ? names[0] : count(names.length, 'project')}
    </span>
  )
}
