import { type ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  icon,
  status,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
  icon?: ReactNode
  status?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <div className="breadcrumbs">{eyebrow}</div>}
        <div className="page-identity">
          {icon}
          <div>
            <div className="page-name">
              <h1>{title}</h1>
              {status}
            </div>
            {description && <p>{description}</p>}
          </div>
        </div>
      </div>
      <div className="page-actions">{actions}</div>
    </div>
  )
}
