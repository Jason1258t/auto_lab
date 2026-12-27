import { ArrowRight, BookOpen, ChevronRight, FlaskConical, Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { usePublications } from '@/entities/publication'
import { useSession } from '@/entities/session'
import { TaskList, useTasks } from '@/entities/task'
import { useWorkspaces, workspaceRights, type Workspace } from '@/entities/workspace'
import { AddResourceButton } from '@/features/workspace-resources'
import { CreateTaskButton } from '@/features/task-form'
import { CreateWorkspaceButton } from '@/features/workspace-form'
import { errorText } from '@/shared/api'
import {
  buttonVariants,
  EmptyState,
  FormError,
  Landscape,
  LoadMore,
  NativeSelect,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'

import { Spotlight } from './Spotlight'

function RecentTasks({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const tasks = useTasks(workspace.id)
  return (
    <section className="panel px-4 py-2 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b py-3">
        <h2 className="section-title">{t('home.recent')}</h2>
        <Link className="text-link" to={`/workspaces/${workspace.id}`}>
          {t('home.allTasks')} <ArrowRight size={16} />
        </Link>
      </div>
      {tasks.isPending && <p className="py-6">{t('common.loading')}</p>}
      {tasks.isError && <FormError error={errorText(tasks.error)} onRetry={() => void tasks.refetch()} />}
      {tasks.data &&
        (tasks.data.length ? (
          <TaskList tasks={tasks.data.slice(0, 4)} />
        ) : (
          <EmptyState illustration="checklist">
            {t(workspaceRights(workspace).editTasks ? 'home.start' : 'tasks.empty')}
          </EmptyState>
        ))}
    </section>
  )
}

function LabHome() {
  const { t } = useTranslation()
  const { me } = useSession()
  const [params, setParams] = useSearchParams()
  const spaces = useWorkspaces('mine')
  const available = spaces.data ?? []
  const current =
    available.find((s) => String(s.id) === params.get('space')) ??
    available.find((s) => workspaceRights(s).editTasks) ??
    available[0]
  const canCreate = current && workspaceRights(current).editTasks
  return (
    <>
      <section className="hero">
        <Landscape className="hero-art" />
        <div className="hero-body">
          <h1 className="hero-title">{t('home.welcome', { name: me?.display_name })}</h1>
          {current ? (
            <div className="mt-5 grid justify-items-start gap-2">
              <NativeSelect
                className="max-w-full"
                value={current.id}
                aria-label={t('home.active')}
                onChange={(e) => setParams({ space: e.target.value }, { replace: true })}
              >
                {available.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
              <LoadMore list={spaces} />
            </div>
          ) : (
            <p className="mt-4">{t(spaces.isPending ? 'common.loading' : 'home.first')}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {canCreate && <CreateTaskButton key={current.id} workspace={current} addResource={(pipelineId, onAdded, version) => (
              <AddResourceButton workspace={current} pipelineId={pipelineId} version={version} onAdded={onAdded} />
            )} />}
            <CreateWorkspaceButton secondary={canCreate} />
          </div>
        </div>
      </section>
      {spaces.isError && <FormError error={errorText(spaces.error)} onRetry={() => void spaces.refetch()} />}
      {spaces.data && (
        <div className="grid gap-6 lg:grid-cols-[1.65fr_1fr]">
          {current ? (
            <RecentTasks key={current.id} workspace={current} />
          ) : (
            <EmptyState illustration="lab">{t('workspaces.empty.mine')}</EmptyState>
          )}
          <section className="panel self-start px-4 py-2 sm:px-6">
            <h2 className="section-title border-b py-3">{t('home.explore')}</h2>
            <ul className="divide-y">
              {[
                { to: '/workspaces', icon: FlaskConical, label: 'nav.workspaces', hint: 'home.spaces' },
                { to: '/library?tab=community', icon: Network, label: 'library.community', hint: 'home.resources' },
                { to: '/library', icon: BookOpen, label: 'library.mine', hint: 'home.private' },
              ].map(({ to, icon: Icon, label, hint }, index) => (
                <li key={to}>
                  <Link className="flex items-center gap-3 py-4 hover:text-primary" to={to}>
                    <span className="tone glyph" data-tone={index}>
                      <Icon size={20} />
                    </span>
                    <div className="grid flex-1 gap-0.5">
                      <span className="font-bold">{t(label)}</span>
                      <span className="text-xs text-muted-foreground">{t(hint)}</span>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  )
}

function ResearchGuide() {
  const { t } = useTranslation()
  const steps = ['draft', 'run', 'review', 'publish']
  return (
    <section className="grid gap-5 border-t pt-8 md:grid-cols-[1fr_1.5fr]">
      <h2 className="max-w-sm text-2xl font-bold sm:text-3xl">{t('guide.title')}</h2>
      <Tabs defaultValue="draft" className="gap-4">
        <TabsList className="max-sm:w-full max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs">
          {steps.map((key) => (
            <TabsTrigger key={key} value={key}>
              {t('guide.' + key)}
            </TabsTrigger>
          ))}
        </TabsList>
        {steps.map((key) => (
          <TabsContent key={key} value={key} className="max-w-xl text-base leading-relaxed text-muted-foreground">
            {t('guide.' + key + 'Hint')}
          </TabsContent>
        ))}
      </Tabs>
    </section>
  )
}

function Welcome({ intro }: { intro: boolean }) {
  const Heading = intro ? 'h1' : 'h2'
  const { t } = useTranslation()
  return (
    <section className="hero">
      <Landscape className={intro ? 'hero-art' : 'hero-art hidden sm:block'} />
      <div className={intro ? 'hero-body' : 'relative p-6 sm:max-w-[60%] sm:p-8'}>
        <Heading className={intro ? 'hero-title' : 'text-2xl font-bold sm:text-3xl'}>{t('home.title')}</Heading>
        <p className="mt-3 max-w-lg leading-relaxed">{t('home.description')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link className={buttonVariants({ size: 'lg' })} to="/signup">
            {t('auth.signupTitle')} <ArrowRight />
          </Link>
          {intro && (
            <Link className={buttonVariants({ size: 'lg', variant: 'outline' })} to="/feed">
              <BookOpen />
              {t('auth.browse')}
            </Link>
          )}
        </div>
      </div>
    </section>
  )
}

export function HomePage() {
  const { t } = useTranslation()
  const { me } = useSession()
  const feed = usePublications()
  const Heading = me ? 'h2' : 'h1'
  const publications = feed.data ?? []
  return (
    <div className="grid gap-8 sm:gap-10">
      {me && <LabHome />}
      {feed.isPending && <p>{t('common.loading')}</p>}
      {feed.isError && <FormError error={errorText(feed.error)} onRetry={() => void feed.refetch()} />}
      {publications.length > 0 && (
        <section className="grid gap-6">
          <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-foreground/60 pb-4">
            <Heading className={me ? 'section-title' : 'page-title'}>{t('home.focus')}</Heading>
            <Link className="text-link" to="/feed">
              {t('home.all')} <ArrowRight size={17} />
            </Link>
          </header>
          <Spotlight publications={publications} signedIn={!!me} />
        </section>
      )}
      {!me && !feed.isPending && <Welcome intro={publications.length === 0} />}
      {feed.data?.length === 0 && <EmptyState illustration="journals">{t('feed.empty')}</EmptyState>}
      {(!me || feed.data?.length === 0) && <ResearchGuide />}
    </div>
  )
}
