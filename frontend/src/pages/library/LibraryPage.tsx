import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, LockKeyhole, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { useLibrary, useRelease, type LibraryFilters as Filters } from '@/entities/library'
import { useSession } from '@/entities/session'
import { useResources, useWorkspaces } from '@/entities/workspace'
import { Gateways } from '@/features/gateways'
import { useSearchTerm } from '@/shared/lib/useSearchTerm'
import { api, call, errorText, type components } from '@/shared/api'
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  EmptyState,
  FormError,
  FormField,
  LoadMore,
  NativeSelect,
  NoMatches,
  PageHeader,
  SearchBox,
  SelectField,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/shared/ui'

import { Catalog } from './Catalog'
import { PackageCard, PackageEditor, Search } from './Community'
import { Install } from './Install'
import { ResourceKind } from './ResourceKind'

type Item = components['schemas']['ItemOut']
type Release = components['schemas']['ReleaseOut']
type Kind = Item['kind']
const kinds: Kind[] = ['skill', 'agent', 'context', 'pipeline', 'mcp_search', 'mcp_context']

function Editor({ initial, close }: { initial?: Item | Release; close: () => void }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const fork = initial && 'mine' in initial && !initial.mine
  const source = fork ? initial.id : initial?.source_release_id
  const [name, setName] = useState(initial?.name ?? '')
  const [kind, setKind] = useState<Kind>(initial?.kind ?? 'skill')
  const [version, setVersion] = useState(String(initial && !fork ? initial.version + 1 : 1))
  const [content, setContent] = useState(initial?.content ?? '')
  const save = useMutation({
    mutationFn: () => call(api.POST('/api/v1/library', { body: { name, kind, version: Number(version), content, source_release_id: source } })),
    onSuccess: async () => {
      cache.removeQueries({ queryKey: ['library'], type: 'inactive' })
      await cache.invalidateQueries({ queryKey: ['library'] })
      close()
    },
  })
  return (
    <form
      className="grid gap-4 [&_textarea]:min-h-36"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <DialogTitle>{t('library.new')}</DialogTitle>
      <p className="text-muted-foreground">{t('library.privateHint')}</p>
      <SelectField
        id="kind"
        label={t('library.type')}
        options={kinds.map((value) => ({ value, label: t('library.' + value) }))}
        value={kind}
        onChange={(v) => setKind(v as Kind)}
        hint={t('library.guides.' + kind)}
      />
      {kind === 'pipeline' && <p className="rounded-lg bg-sky p-3 text-sm">{t('library.pipelineScope')}</p>}
      {fork && <p className="text-sm text-muted-foreground">{t('library.forkHint', { author: initial.author, version: initial.version })}</p>}
      {initial && !fork && <p className="text-sm text-muted-foreground">{t('library.versionHint')}</p>}
      <FormField id="item-name" label={t('library.name')} value={name} onChange={setName} maxLength={100} />
      <FormField id="version" type="number" label={t('library.version')} value={version} onChange={setVersion} />
      <FormField
        id="content"
        label={t('library.' + kind)}
        value={content}
        onChange={setContent}
        hint={kind.startsWith('mcp_') ? t('library.moduleHint') : t('library.noSecrets')}
        multiline={!kind.startsWith('mcp_')}
        maxLength={kind === 'pipeline' ? 100000 : 8000}
      />
      {save.isError && <FormError error={errorText(save.error)} />}
      <Button disabled={save.isPending} type="submit">
        {t('library.save')}
      </Button>
    </form>
  )
}

function isRelease(item: Item | Release): item is Release {
  return 'author' in item
}

function releaseLink(id: number) {
  return `/library?tab=community&release=${id}`
}

function Shelf({ community }: { community: boolean }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const cache = useQueryClient()
  const [params, setParams] = useSearchParams()
  const releaseId = community ? Number(params.get('release')) : 0
  const linked = useRelease(me?.id, releaseId)
  const [picked, setSelected] = useState<Item | Release>()
  const selected = picked ?? (linked.isSuccess ? linked.data : undefined)
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [notice, setNotice] = useState('')
  const [filters, setFilters] = useState<Filters>({ author: '', starred: false, sort: 'recent' })
  const [editingPackage, setEditingPackage] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind | ''>('')
  const q = useSearchTerm(query)
  const list = useLibrary(me?.id, community, { ...filters, q, kind: kind || undefined })
  const items = list.data?.pages.flat() ?? []
  function resetFilters() {
    setQuery('')
    setKind('')
    setFilters({ ...filters, author: '', starred: false })
  }
  function close() {
    if (params.has('release')) {
      const next = new URLSearchParams(params)
      next.delete('release')
      setParams(next, { replace: true })
    }
    setSelected(undefined)
    setEditing(false)
    setEditingPackage(false)
    setConfirm(false)
    action.reset()
  }
  const action = useMutation({
    mutationFn: async (id: number) => {
      if (community) await call(api.DELETE('/api/v1/community/{release_id}', { params: { path: { release_id: id } } }))
      else await call(api.POST('/api/v1/library/{item_id}/publish', { params: { path: { item_id: id } } }))
    },
    onSuccess: async () => {
      setNotice(t(community ? 'library.withdrawn' : 'library.published'))
      cache.removeQueries({ queryKey: ['library'], type: 'inactive' })
      await cache.invalidateQueries({ queryKey: ['library'] })
      close()
    },
  })
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          {t(community ? 'library.publicHint' : 'library.privateHint')}
        </p>
        {!community && (
          <Button onClick={() => setEditing(true)}>
            <Plus />
            {t('library.new')}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox ref={search} label={t('library.search')} value={query} change={(v) => setQuery(v.slice(0, 200))} />
        <NativeSelect value={kind} aria-label={t('library.filter')} onChange={(e) => setKind(e.target.value as Kind | '')}>
          <option value="">{t('library.all')}</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {t('library.' + k)}
            </option>
          ))}
        </NativeSelect>
        {community && <Search filters={filters} change={setFilters} />}
      </div>
      {kind && <p className="text-sm text-muted-foreground">{t('library.guides.' + kind)}</p>}
      {linked.isLoading && <p>{t('common.loading')}</p>}
      {linked.isError && <div>
        <FormError error={errorText(linked.error)} onRetry={() => void linked.refetch()} />
        <Button variant="outline" onClick={close}>{t('library.browse')}</Button>
      </div>}
      {notice && <p role="status">{notice}</p>}
      {list.isPending && <p>{t('common.loading')}</p>}
      {list.isError && <FormError error={errorText(list.error)} onRetry={() => void list.refetch()} />}
      {list.isSuccess && !items.length && (
        q || kind || filters.author || filters.starred ? (
          <NoMatches message={t(community ? 'library.noMatch' : 'library.noResults')} reset={resetFilters} search={search} />
        ) : (
          <EmptyState illustration="journals">{t(community ? 'library.emptyPublic' : 'library.empty')}</EmptyState>
        )
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) =>
          'author' in item ? (
            <PackageCard
              key={item.package_id}
              item={item}
              open={() => {
                setNotice('')
                setSelected(item)
              }}
              onAuthor={(author) => setFilters({ ...filters, author: '@' + author })}
            />
          ) : (
            <button
              key={item.id}
              className="tile flex min-w-0 flex-col gap-3 p-5 text-left hover:text-primary"
              onClick={() => {
                setNotice('')
                setSelected(item)
              }}
            >
              <span className="w-full">
                <ResourceKind kind={item.kind} version={item.version} />
              </span>
              <span className="font-heading text-xl font-semibold wrap-anywhere">{item.name}</span>
              {(item.kind === 'skill' || item.kind === 'agent' || item.kind === 'context') && (
                <span className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{item.content}</span>
              )}
              <span className="mt-auto flex w-full items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
                <LockKeyhole size={15} />
                {t('library.private')}
              </span>
            </button>
          ),
        )}
      </div>
      {list.hasNextPage && (
        <Button variant="outline" disabled={list.isFetching} onClick={() => void list.fetchNextPage()}>
          {t('library.more')}
        </Button>
      )}
      <Dialog
        open={editing || !!selected}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
          {editing ? (
            <Editor initial={selected} close={close} />
          ) : (
            selected && (
              <>
                <DialogTitle className="pr-8 wrap-anywhere">
                  {isRelease(selected) ? selected.title : selected.name} · v{selected.version}
                </DialogTitle>
                <ResourceKind kind={selected.kind} />
                {selected.kind === 'agent' && <p>{t('library.guides.agent')}</p>}
                <div className="flex flex-wrap gap-4">
                  {isRelease(selected) && (
                    <Link className="text-link" to={releaseLink(selected.id)}>{t('library.permalink')}</Link>
                  )}
                  {selected.source_release_id != null && (
                    <Link className="text-link" to={releaseLink(selected.source_release_id)}>
                      {t('library.originalRelease', { id: selected.source_release_id })}
                    </Link>
                  )}
                </div>
                <p>
                  {isRelease(selected)
                    ? t('library.publisher', { author: selected.author, displayName: selected.author_display_name })
                    : t('library.private')}
                </p>
                {isRelease(selected) && selected.description && (
                  <p className="whitespace-pre-wrap wrap-anywhere">{selected.description}</p>
                )}
                <pre className="max-h-60 overflow-auto rounded-lg bg-muted p-4 text-sm whitespace-pre-wrap wrap-anywhere">
                  {selected.content}
                </pre>
                {editingPackage && isRelease(selected) ? (
                  <PackageEditor item={selected} close={close} />
                ) : confirm ? (
                  <>
                    <p>{t(community ? 'library.confirmWithdraw' : 'library.confirm')}</p>
                    <Button disabled={action.isPending} onClick={() => action.mutate(selected.id)}>
                      {t(community ? 'library.withdraw' : 'library.publish')}
                    </Button>
                    <Button variant="outline" onClick={() => setConfirm(false)}>
                      {t('common.cancel')}
                    </Button>
                    {action.isError && <FormError error={errorText(action.error)} />}
                  </>
                ) : (
                  <>
                    <Install item={selected} />
                    <div className="flex flex-wrap gap-2 border-t pt-4">
                      <Button variant="outline" onClick={() => setEditing(true)}>
                        {t(isRelease(selected) && !selected.mine ? 'library.copy' : 'library.revise')}
                      </Button>
                      {isRelease(selected) && selected.mine && (
                        <Button variant="outline" onClick={() => setEditingPackage(true)}>
                          {t('library.editPackage')}
                        </Button>
                      )}
                      {(!community || (isRelease(selected) && selected.mine)) && (
                        <Button variant="outline" onClick={() => setConfirm(true)}>
                          {t(community ? 'library.withdraw' : 'library.review')}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Installed() {
  const { t } = useTranslation()
  const spaces = useWorkspaces('mine')
  const [id, setId] = useState('')
  const resources = useResources(Number(id))
  return (
    <div className="grid gap-4">
      <SelectField
        id="installed-space"
        label={t('library.space')}
        value={id}
        onChange={setId}
        options={[
          { value: '', label: t('library.choose') },
          ...(spaces.data ?? []).map((s) => ({ value: String(s.id), label: s.name })),
        ]}
      />
      <LoadMore list={spaces} />
      {id && (
        <Link className="text-link" to={`/workspaces/${id}`}>
          {t('library.go')} <ArrowRight size={15} />
        </Link>
      )}
      {spaces.isError && <FormError error={errorText(spaces.error)} />}
      {id && resources.isPending && <p>{t('common.loading')}</p>}
      {resources.isError && <FormError error={errorText(resources.error)} />}
      {resources.data?.length === 0 && <EmptyState illustration="tray">{t('library.none')}</EmptyState>}
      {resources.data?.map((r) => (
        <details key={r.id} className="min-w-0 rounded-lg border bg-card p-4 wrap-anywhere">
          <summary className="cursor-pointer font-bold">
            {r.name} · {t('library.' + r.kind)}
          </summary>
          <p className="mt-3 whitespace-pre-wrap">{r.content}</p>
        </details>
      ))}
    </div>
  )
}

export function LibraryPage() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab = ['community', 'workspace', 'gateways', 'catalog'].find((name) => name === params.get('tab')) ?? 'mine'
  return (
    <section className="grid gap-6">
      <PageHeader scene="library" title={t('nav.library')} description={t('library.description')} />
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'mine' ? {} : { tab: String(v) })}>
        <TabsList className="max-sm:w-full max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs">
          <TabsTrigger value="mine">{t('library.mine')}</TabsTrigger>
          <TabsTrigger value="catalog">{t('catalog.title')}</TabsTrigger>
          <TabsTrigger value="workspace">{t('library.see')}</TabsTrigger>
          <TabsTrigger value="gateways">{t('gateway.title')}</TabsTrigger>
          <TabsTrigger value="community">{t('library.community')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <p className="text-sm text-muted-foreground">{t('shelves.' + tab)}</p>
      {tab === 'catalog' ? <Catalog /> : tab === 'gateways' ? <Gateways /> : tab === 'workspace' ? <Installed /> : <Shelf key={tab + (params.get('release') ?? '')} community={tab === 'community'} />}
    </section>
  )
}
