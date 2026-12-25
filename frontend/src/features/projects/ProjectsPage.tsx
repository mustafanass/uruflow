import { withTab } from '@/shared/utils/url'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ReleaseTable } from '@/features/releases/ReleaseTable'

import { Plus, RotateCcw } from 'lucide-react'

import { CreateProject } from '@/features/projects/CreateProject'
import { api } from '@/shared/api'
import { useWorkspace } from '@/shared/hooks'
import {
  LoadingIndicator,
  PageHeader,
  Panel,
  Spinner,
  Tabs,
  TabPanel,
} from '@/shared/ui'
import { count, errorText } from '@/shared/utils'

import { ProjectTable } from './ProjectTable'

export default function ProjectsPage() {
  const { snapshot, canOperate, fleetAccess, notify } = useWorkspace()
  const [creating, setCreating] = useState(false)
  const [reloading, setReloading] = useState(false)
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'Releases' ? 'Releases' : 'Projects'
  return (
    <>
      <PageHeader
        title="Projects"
        actions={
          <>
            {canOperate && fleetAccess && (
              <>
                <button
                  className="button"
                  disabled={reloading}
                  aria-busy={reloading}
                  onClick={async () => {
                    setReloading(true)
                    try {
                      const result = await api<{
                        problems: string[] | null
                      }>('/api/projects/reload', { method: 'POST' })
                      notify(
                        result.problems?.length
                          ? `Reloaded with ${count(result.problems.length, 'configuration problem')}`
                          : 'Project definitions reloaded',
                        result.problems?.length ? 'error' : 'success',
                      )
                    } catch (failure) {
                      notify(errorText(failure), 'error')
                    } finally {
                      setReloading(false)
                    }
                  }}
                >
                  {reloading ? (
                    <LoadingIndicator small />
                  ) : (
                    <RotateCcw size={15} />
                  )}
                  {reloading ? 'Reloading…' : 'Reload definitions'}
                </button>
                <button
                  className="button primary"
                  onClick={() => setCreating(true)}
                >
                  <Plus size={17} />
                  Create project
                </button>
              </>
            )}
          </>
        }
      />
      <Tabs
        items={['Projects', 'Releases']}
        value={tab}
        onChange={(value) =>
          setParams((current) => withTab(current, value, 'Projects'))
        }
      />
      {snapshot ? (
        <TabPanel value={tab}>
          {tab === 'Releases' ? (
            <Panel>
              <ReleaseTable releases={snapshot.releases} />
            </Panel>
          ) : (
            <Panel>
              <ProjectTable
                snapshot={snapshot}
                canCreate={canOperate && fleetAccess}
              />
            </Panel>
          )}
        </TabPanel>
      ) : (
        <Spinner />
      )}
      {creating && <CreateProject onClose={() => setCreating(false)} />}
    </>
  )
}
