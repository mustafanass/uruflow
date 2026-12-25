import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { Download, Plus } from 'lucide-react'

import { ContainerTable } from '@/features/containers/ContainerTable'
import { useWorkspace } from '@/shared/hooks'
import { PageHeader, Panel, Spinner, Tabs, TabPanel } from '@/shared/ui'
import { withTab } from '@/shared/utils/url'

import { AgentTable } from './AgentTable'
import { EnrollAgent } from './EnrollAgent'

export default function AgentsPage() {
  const { snapshot, canAdmin, canOperate } = useWorkspace()
  const [enrolling, setEnrolling] = useState(false)
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'Containers' ? 'Containers' : 'Agents'
  return (
    <>
      <PageHeader
        title="Agents"
        actions={
          <>
            {canOperate && (
              <a
                className="button"
                href="/api/trust-root"
                download="uruflow-ca.crt"
              >
                <Download size={15} />
                CA certificate
              </a>
            )}
            {canAdmin && (
              <button
                className="button primary"
                onClick={() => setEnrolling(true)}
              >
                <Plus size={17} />
                Enroll agent
              </button>
            )}
          </>
        }
      />
      <Tabs
        items={['Agents', 'Containers']}
        value={tab}
        onChange={(value) =>
          setParams((current) => withTab(current, value, 'Agents'))
        }
      />
      {snapshot ? (
        <TabPanel value={tab}>
          {tab === 'Containers' ? (
            <Panel>
              <ContainerTable containers={snapshot.containers} />
            </Panel>
          ) : (
            <Panel>
              <AgentTable snapshot={snapshot} />
            </Panel>
          )}
        </TabPanel>
      ) : (
        <Spinner />
      )}
      {enrolling && <EnrollAgent onClose={() => setEnrolling(false)} />}
    </>
  )
}
