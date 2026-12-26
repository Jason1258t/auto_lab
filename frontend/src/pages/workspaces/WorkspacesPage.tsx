import { FlaskConical } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useSearchParams } from 'react-router'

import { useSession } from '@/entities/session'
import { useWorkspaces, WorkspaceCard, type WorkspaceScope } from '@/entities/workspace'
import { CreateWorkspaceButton } from '@/features/workspace-form'
import { errorText } from '@/shared/api'
import { EmptyState, FormError, LoadMore, PageHeader, NoMatches, SearchBox, Tabs, TabsList, TabsTrigger } from '@/shared/ui'

const SCOPES: WorkspaceScope[] = ['mine', 'public', 'free']

function WorkspaceList({ scope }: { scope: WorkspaceScope }) {
  const { t } = useTranslation()
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const workspaces = useWorkspaces(scope)
  if (workspaces.isPending) return <p className="text-muted-foreground">{t('common.loading')}</p>
  if (workspaces.isError)
    return <FormError error={errorText(workspaces.error)} onRetry={() => void workspaces.refetch()} />
  if (workspaces.data.length === 0) {
    return <EmptyState icon={FlaskConical}>{t(`workspaces.empty.${scope}`)}</EmptyState>
  }
  const term = query.trim().toLowerCase()
  const matches = workspaces.data.filter((w) =>
    [w.name, w.description].some((text) => text?.toLowerCase().includes(term)),
  )
  return (
    <>
      <SearchBox ref={search} label={t('workspaces.search')} value={query} change={setQuery} />
      {!matches.length && <NoMatches message={t('workspaces.noMatch')} search={search} reset={() => setQuery('')} />}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {matches.map((w) => (
          <li key={w.id}>
            <Link to={`/workspaces/${w.id}`} className="block h-full rounded-xl">
              <WorkspaceCard workspace={w} />
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore filters list={workspaces} />
    </>
  )
}

export function WorkspacesPage({ publicOnly = false }: { publicOnly?: boolean }) {
  const { me } = useSession()
  const { t } = useTranslation()
  // The tab is in the address, so "back" returns to the same tab.
  const [params, setParams] = useSearchParams()
  if (publicOnly && me) return <Navigate to="/workspaces?scope=public" replace />
  if (publicOnly)
    return (
      <section className="grid gap-6">
        <PageHeader scene="labs" title={t('nav.labs')} description={t('workspaces.publicHint')} />
        <WorkspaceList scope="public" />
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
        onValueChange={(value) => setParams(value === 'mine' ? {} : { scope: String(value) }, { replace: true })}
      >
        <TabsList>
          {SCOPES.map((s) => (
            <TabsTrigger key={s} value={s}>
              {t(`workspaces.tabs.${s}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <WorkspaceList key={scope} scope={scope} />
    </section>
  )
}
