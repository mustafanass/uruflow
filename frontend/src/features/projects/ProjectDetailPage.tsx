import { Boxes } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { ProjectActivity } from '@/features/activity/ProjectActivity'
import { useWorkspace } from '@/shared/hooks'
import {
  EmptyState,
  PageHeader,
  ResourceIcon,
  Spinner,
  Tabs,
  TabPanel,
} from '@/shared/ui'
import { withTab } from '@/shared/utils/url'

import { projectSummary } from './project-summary'
import { ProjectActions } from './ProjectActions'
import { ProjectBadge } from './ProjectBadge'
import { ProjectConfiguration } from './ProjectConfiguration'
import { ProjectDelete } from './ProjectDelete'
import { ProjectOverview } from './ProjectOverview'
import { ProjectPlacement } from './ProjectPlacement'
import { ProjectPush } from './ProjectPush'
import { ProjectReleases } from './ProjectReleases'
import { ProjectStatus } from './ProjectStatus'

export default function ProjectDetailPage() {
  const { name = '' } = useParams()
  const { snapshot, canOperate, canAdmin } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const tabs = [
    'Overview',
    'Releases',
    ...(canOperate ? ['Configuration', 'Settings'] : []),
    'Activity',
  ]
  const legacyTab = params.get('tab') || ''
  const requestedTab = legacyTab === 'Variables' ? 'Configuration' : legacyTab
  const tab = tabs.includes(requestedTab) ? requestedTab : 'Overview'
  if (!snapshot) {
    return <Spinner />
  }
  const project = snapshot.projects.find((candidate) => candidate.name === name)
  if (!project) {
    return (
      <EmptyState
        title="Project not found"
        detail="This project is not loaded in the current control plane."
        action={
          <Link to="/projects" className="button">
            View projects
          </Link>
        }
      />
    )
  }
  const summary = projectSummary(project, snapshot)
  return (
    <>
      <PageHeader
        title={project.name}
        icon={<ResourceIcon icon={Boxes} large />}
        status={<ProjectBadge summary={summary} />}
        eyebrow={<Link to="/projects">Projects</Link>}
        description={<ProjectPlacement project={project} snapshot={snapshot} />}
        actions={
          canOperate && (
            <ProjectActions
              key={project.name}
              project={project}
              snapshot={snapshot}
            />
          )
        }
      />
      <ProjectStatus summary={summary} snapshot={snapshot} />
      <Tabs
        items={tabs}
        value={tab}
        onChange={(value) =>
          setParams((current) => withTab(current, value, 'Overview'))
        }
      />
      <TabPanel value={tab}>
        {tab === 'Overview' && (
          <ProjectOverview summary={summary} snapshot={snapshot} />
        )}
        {tab === 'Releases' && <ProjectReleases name={project.name} />}
        {tab === 'Configuration' && (
          <ProjectConfiguration
            key={project.name}
            project={project}
            initialSecrets={legacyTab === 'Variables'}
          />
        )}
        {tab === 'Settings' && (
          <>
            <ProjectPush key={project.name} name={project.name} />
            {canAdmin && <ProjectDelete name={project.name} />}
          </>
        )}
        {tab === 'Activity' && (
          <ProjectActivity name={project.name} snapshot={snapshot} />
        )}
      </TabPanel>
    </>
  )
}
