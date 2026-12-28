// One workspace: name, description, facts and the actions the user may
// use. People inside also see tabs: tasks, files, members, activity.
import { Activity, BookOpen, Files, GitFork, ListChecks, Settings, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'

import { useSession } from '@/entities/session'

import { useWorkspace, useWorkspaceFacts, workspaceRights, type Workspace } from '@/entities/workspace'
import { WorkspaceActions } from '@/features/workspace-actions'
import { ApiError, errorText } from '@/shared/api'
import { Alert, AlertDescription, FormError, MissingPage, Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui'
import { ForkButton, ForkSnapshot, StudyTools } from '@/widgets/research'
import { WorkspaceActivity } from '@/widgets/workspace-activity'
import { WorkspaceFiles } from '@/widgets/workspace-files'
import { WorkspaceMembers } from '@/widgets/workspace-members'
import { WorkspaceTasks } from '@/widgets/workspace-tasks'
import { WorkspaceWorks } from '@/widgets/workspace-works'

import { WorkspaceSettings } from './WorkspaceSettings'

function WorkspaceHeader({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const facts = useWorkspaceFacts(workspace)
  return (
    <header className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <h1 className="page-title">{workspace.name}</h1>
          <p className="text-sm text-muted-foreground">{facts}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {workspace.visibility === 'public' && <ForkButton key={workspace.id} workspace={workspace} />}
          {me ? <WorkspaceActions workspace={workspace} /> : workspaceRights(workspace).take && (
            <Link className="text-link" to="/login" state={{ from: `/workspaces/${workspace.id}` }}>
              {t('workspace.loginTake')}
            </Link>
          )}
        </div>
      </div>
      {workspace.forked_from_id && <Link className="text-link w-fit" to={'/workspaces/' + workspace.forked_from_id}>
        <GitFork size={16} />{t('fork.parent', { id: workspace.forked_from_id })}
      </Link>}
      {workspace.description && (
        <p className="max-w-3xl whitespace-pre-line text-muted-foreground">{workspace.description}</p>
      )}
      <StudyTools key={workspace.id} source={'workspace:' + workspace.id} />
      {workspace.archived_at && (
        <Alert>
          <AlertDescription>{t('workspace.archivedNote')}</AlertDescription>
        </Alert>
      )}
    </header>
  )
}

type Tab = 'snapshot' | 'tasks' | 'works' | 'files' | 'members' | 'activity' | 'settings'

const icons = { snapshot: GitFork, tasks: ListChecks, works: BookOpen, files: Files, members: Users, activity: Activity, settings: Settings }

/** The tabs for people inside the workspace (admins too). Visitors of a
 *  public workspace see only its accepted works. */
function WorkspaceTabs({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const [params, setParams] = useSearchParams()
  const rights = workspaceRights(workspace)
  const admin = Boolean(me?.is_admin)
  if (!rights.seeInside && !admin) {
    return workspace.visibility === 'public' ? <WorkspaceWorks workspace={workspace} /> : null
  }

  const tabs: Tab[] = ['tasks', 'works', 'files', 'members']
  if (workspace.forked_from_id || workspace.has_snapshot) tabs.splice(1, 0, 'snapshot')
  if (rights.readActivity || admin) tabs.push('activity')
  if (rights.editTasks) tabs.push('settings')
  const tab = tabs.find((name) => name === params.get('tab')) ?? 'tasks'
  const panels: Record<Tab, ReactNode> = {
    snapshot: <ForkSnapshot key={workspace.id} workspace={workspace} />,
    settings: <WorkspaceSettings key={workspace.id} workspace={workspace} />,
    tasks: <WorkspaceTasks key={workspace.id} workspace={workspace} />,
    works: <WorkspaceWorks workspace={workspace} />,
    files: <WorkspaceFiles workspace={workspace} />,
    members: <WorkspaceMembers workspace={workspace} />,
    activity: <WorkspaceActivity workspace={workspace} />,
  }
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setParams(value === 'tasks' ? {} : { tab: String(value) }, { replace: true })}
      className="gap-4"
    >
      <TabsList className="max-w-full flex-wrap max-sm:w-full max-sm:grid max-sm:grid-cols-4 max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs max-sm:[&_svg]:hidden">
        {tabs.map((name) => {
          const Icon = icons[name]
          return (
            <TabsTrigger key={name} value={name}>
              <Icon />
              {t(`workspace.tabs.${name}`)}
            </TabsTrigger>
          )
        })}
      </TabsList>
      {tabs.map((name) => (
        <TabsContent key={name} value={name}>
          {panels[name]}
        </TabsContent>
      ))}
    </Tabs>
  )
}

export function WorkspacePage() {
  const { t } = useTranslation()
  const { me } = useSession()
  const id = Number(useParams().workspaceId)
  const workspace = useWorkspace(id)
  if (workspace.error instanceof ApiError && workspace.error.status === 404) {
    return (
      <MissingPage
        message={t('workspace.notFound')}
        to={me ? '/workspaces' : '/labs'}
        back={t(me ? 'nav.workspaces' : 'nav.labs')}
      />
    )
  }
  return (
    <section className="grid gap-6">
      <Link to={me ? '/workspaces' : '/labs'} className="text-link w-fit">
        ← {t(me ? 'nav.workspaces' : 'nav.labs')}
      </Link>
      {workspace.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {workspace.isError && <FormError error={errorText(workspace.error)} onRetry={() => void workspace.refetch()} />}
      {workspace.data && (
        <>
          <WorkspaceHeader workspace={workspace.data} />
          <WorkspaceTabs workspace={workspace.data} />
        </>
      )}
    </section>
  )
}
