import type { ProjectService } from './project-service'

export function ServiceName({
  service: { name, label, definition },
}: {
  service: ProjectService
}) {
  const ports = (definition?.ports || []).map((port) => ':' + port.host)
  return (
    <span className="service-name">
      <strong title={name}>{label}</strong>
      {ports.length > 0 && <small>{ports.join(' ')}</small>}
    </span>
  )
}
