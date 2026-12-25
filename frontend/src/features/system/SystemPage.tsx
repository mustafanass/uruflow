import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'

import { RegistryCatalog } from '@/features/registry/RegistryCatalog'
import { useWorkspace } from '@/shared/hooks'
import { EmptyState, PageHeader, Tabs, TabPanel } from '@/shared/ui'

import { AccessManagement } from './access/AccessManagement'
import { AuditLog } from './AuditLog'
import { ServerOverview } from './ServerOverview'
import {
  sectionForTab,
  type SystemPath,
  systemSections,
  visibleSections,
} from './system-sections'

export default function SystemPage() {
  const { canAdmin, fleetAccess } = useWorkspace()
  const { section } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const current = systemSections.find((item) => item.path === section)
  if (!current) {
    const start = sectionForTab(params.get('tab'))
    return <Navigate replace to={'/system/' + start} />
  }
  const visible = visibleSections(canAdmin, fleetAccess)

  function open(label: string) {
    const next = visible.find((item) => item.label === label)
    if (next) {
      navigate('/system/' + next.path)
    }
  }

  return (
    <>
      <PageHeader title="System" />
      <Tabs
        items={visible.map((item) => item.label)}
        value={current.label}
        onChange={open}
      />
      <TabPanel value={current.label}>
        {visible.includes(current) ? (
          <SectionContent path={current.path} />
        ) : (
          <EmptyState
            title={
              current.access === 'admin'
                ? 'Administrator access required'
                : 'Access to all projects required'
            }
            detail="Ask an administrator of this workspace."
          />
        )}
      </TabPanel>
    </>
  )
}

function SectionContent({ path }: { path: SystemPath }) {
  switch (path) {
    case 'server':
      return <ServerOverview />
    case 'images':
      return <RegistryCatalog />
    case 'users':
      return <AccessManagement />
    case 'audit':
      return <AuditLog />
  }
}
