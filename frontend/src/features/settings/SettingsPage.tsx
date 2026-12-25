import { Navigate, useNavigate, useParams } from 'react-router-dom'

import { useWorkspace } from '@/shared/hooks'
import { EmptyState, PageHeader, Tabs, TabPanel } from '@/shared/ui'

import { AccessManagement } from './access/AccessManagement'
import { AgentReporting } from './AgentReporting'
import { AuditLog } from './AuditLog'
import { RegistryPage } from './RegistryPage'
import { ServerOverview } from './ServerOverview'
import {
  type SettingsPath,
  settingsSections,
  visibleSections,
} from './settings-sections'
import { WebhookDeliveries } from './WebhookDeliveries'
import { WebhookSettings } from './WebhookSettings'

export default function SettingsPage() {
  const { canAdmin, fleetAccess } = useWorkspace()
  const { section } = useParams()
  const navigate = useNavigate()
  const current = settingsSections.find((item) => item.path === section)
  if (!current) {
    return <Navigate replace to="/settings/server" />
  }
  const visible = visibleSections(canAdmin, fleetAccess)

  function open(label: string) {
    const next = visible.find((item) => item.label === label)
    if (next) {
      navigate('/settings/' + next.path)
    }
  }

  return (
    <>
      <PageHeader title="Settings" />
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

function SectionContent({ path }: { path: SettingsPath }) {
  switch (path) {
    case 'server':
      return <ServerOverview />
    case 'registry':
      return <RegistryPage />
    case 'webhooks':
      return (
        <>
          <WebhookSettings />
          <WebhookDeliveries />
        </>
      )
    case 'agents':
      return <AgentReporting />
    case 'access':
      return <AccessManagement />
    case 'audit':
      return <AuditLog />
  }
}
