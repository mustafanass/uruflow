import { Badge } from '@/shared/ui'

import { noteText, projectNote, type ProjectSummary } from './project-summary'

export function ProjectBadge({ summary }: { summary: ProjectSummary }) {
  const note = projectNote(summary)
  return <Badge label={noteText(note)} tone={note.tone} />
}
