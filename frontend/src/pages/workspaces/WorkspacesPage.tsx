import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useSearchParams } from 'react-router'

import { useSession } from '@/entities/session'
import { useWorkspaces, WorkspaceCard, type WorkspaceScope } from '@/entities/workspace'
import { CreateWorkspaceButton } from '@/features/workspace-form'
import { errorText } from '@/shared/api'
import { useSearchTerm } from '@/shared/lib/useSearchTerm'
import { EmptyState, FormError, LoadMore, PageHeader, NoMatches, SearchBox, Tabs, TabsList, TabsTrigger } from '@/shared/ui'

const SCOPES: WorkspaceScope[] = ['mine', 'public', 'free']

function WorkspaceList({ scope }: { scope: WorkspaceScope }) {
  const { t } = useTranslation()
  const search = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const query = (params.get('q') ?? '').slice(0, 200)
  const q = useSearchTerm(query)
  const workspaces = useWorkspaces(scope, q)
  function setQuery(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value.slice(0, 200))
    else next.delete('q')
    setParams(next, { replace: true })
  }
  return (
    <>
      <div className="flex">
        <SearchBox ref={search} label={t('workspaces.search')} value={query} change={setQuery} />
      </div>
      {workspaces.isPending && <p>{t('common.loading')}</p>}
      {workspaces.isError && <FormError error={errorText(workspaces.error)} onRetry={() => void workspaces.refetch()} />}
      {workspaces.data?.length === 0 && (q
        ? <NoMatches message={t('workspaces.noMatch')} search={search} reset={() => setQuery('')} />
        : <EmptyState illustration="lab">{t(`workspaces.empty.${scope}`)}</EmptyState>)}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {workspaces.data?.map((w) => (
          <li key={w.id}>
            <Link to={`/workspaces/${w.id}`} className="block h-full rounded-xl">
              <WorkspaceCard workspace={w} />
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={workspaces} />
    </>
  )
}

export function WorkspacesPage({ publicOnly = false }: { publicOnly?: boolean }) {
  const { me } = useSession()
  const { t } = useTranslation()
  // The tab is in the address, so "back" returns to the same tab.
  const [params, setParams] = useSearchParams()
  function switchScope(value: unknown) {
    const next = new URLSearchParams(params)
    if (value === 'mine') next.delete('scope')
    else next.set('scope', String(value))
    setParams(next, { replace: true })
  }
  const publicScope = params.get('scope') === 'free' ? 'free' : 'public'
  if (publicOnly && me) {
    const next = new URLSearchParams(params)
    next.set('scope', publicScope)
    return <Navigate to={'/workspaces?' + next} replace />
  }
  if (publicOnly)
    return (
      <section className="grid gap-6">
        <PageHeader scene="labs" title={t('nav.labs')} description={t('workspaces.publicHint')} />
        <Tabs value={publicScope} onValueChange={switchScope}>
          <TabsList>
            <TabsTrigger value="public">{t('workspaces.tabs.public')}</TabsTrigger>
            <TabsTrigger value="free">{t('workspaces.archives')}</TabsTrigger>
          </TabsList>
        </Tabs>
        {publicScope === 'free' && <p>{t('workspaces.archiveHint')}</p>}
        <WorkspaceList scope={publicScope} />
      </section>
    )
  const scope = SCOPES.find((s) => s === params.get('scope')) ?? 'mine'
  return (
    <section className="grid gap-6">
      <PageHeader scene="labs" title={t('workspaces.title')} description={t('workspaces.description')}>
        <CreateWorkspaceButton />
      </PageHeader>
      <Tabs
        value={scope}
        onValueChange={switchScope}
      >
        <TabsList>
          {SCOPES.map((s) => (
            <TabsTrigger key={s} value={s}>
              {t(`workspaces.tabs.${s}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {scope === 'free' && <p>{t('workspaces.archiveHint')}</p>}
      <WorkspaceList key={scope} scope={scope} />
    </section>
  )
}
