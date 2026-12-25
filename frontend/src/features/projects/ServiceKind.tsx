import { GitBranch, ListChecks, Package } from 'lucide-react'

import type { Project } from '@/shared/types'

import { type ProjectService, serviceKind } from './project-service'

export function ServiceKind({
  service,
  project,
}: {
  service: ProjectService
  project: Project
}) {
  const kind = serviceKind(service, project)
  if (!kind) {
    return null
  }
  const Icon = kindIcon(service)
  return (
    <span className="service-kind">
      <Icon size={13} aria-hidden="true" />
      <span>{kind}</span>
    </span>
  )
}

function kindIcon({ definition }: ProjectService) {
  if (definition?.mode === 'job') {
    return ListChecks
  }
  return definition?.image ? Package : GitBranch
}
