import { Navigate, useNavigate, useParams } from 'react-router-dom'

import { useWorkspace } from '@/shared/hooks'
import { EmptyState, PageHeader, Tabs, TabPanel } from '@/shared/ui'

import { AgentReporting } from './AgentReporting'
import { RegistrySettings } from './RegistrySettings'
import { WebhookDeliveries } from './WebhookDeliveries'
import { WebhookSettings } from './WebhookSettings'

type SettingsPath = 'registry' | 'webhooks' | 'agents'

const sections: { path: SettingsPath; label: string }[] = [
  { path: 'registry', label: 'Registry' },
  { path: 'webhooks', label: 'Webhooks' },
  { path: 'agents', label: 'Agents' },
]

export default function SettingsPage() {
  const { canAdmin } = useWorkspace()
  const { section } = useParams()
  const navigate = useNavigate()
  if (!canAdmin) {
    return (
      <>
        <PageHeader title="Settings" />
        <EmptyState
          title="Administrator access required"
          detail="Ask an administrator of this workspace."
        />
      </>
    )
  }
  const current = sections.find((item) => item.path === section)
  if (!current) {
    return <Navigate replace to="/settings/registry" />
  }

  function open(label: string) {
    const next = sections.find((item) => item.label === label)
    if (next) {
      navigate('/settings/' + next.path)
    }
  }

  return (
    <>
      <PageHeader title="Settings" />
      <Tabs
        items={sections.map((item) => item.label)}
        value={current.label}
        onChange={open}
      />
      <TabPanel value={current.label}>
        <SectionContent path={current.path} />
      </TabPanel>
    </>
  )
}

function SectionContent({ path }: { path: SettingsPath }) {
  switch (path) {
    case 'registry':
      return <RegistrySettings />
    case 'webhooks':
      return (
        <>
          <WebhookSettings />
          <WebhookDeliveries />
        </>
      )
    case 'agents':
      return <AgentReporting />
  }
}
