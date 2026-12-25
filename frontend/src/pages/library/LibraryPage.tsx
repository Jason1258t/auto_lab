import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Boxes, LockKeyhole, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useSession } from '@/entities/session'
import { useResources, useWorkspaces, workspaceRights } from '@/entities/workspace'
import { api, call, errorText, type components } from '@/shared/api'
import { Button, Dialog, DialogContent, DialogTitle, FormError, FormField, SelectField, Tabs, TabsList, TabsTrigger } from '@/shared/ui'

import { PackageCard, PackageEditor, Search, type Filters } from './Community'

type Item = components['schemas']['ItemOut']
type Release = components['schemas']['ReleaseOut']
type Kind = Item['kind']
const kinds: Kind[] = ['skill', 'context', 'pipeline', 'mcp_search', 'mcp_context']

function Editor({ initial, close }: { initial?: Item; close: () => void }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [name, setName] = useState(initial?.name ?? '')
  const [kind, setKind] = useState<Kind>(initial?.kind ?? 'skill')
  const [version, setVersion] = useState(String(initial ? initial.version + 1 : 1))
  const [content, setContent] = useState(initial?.content ?? '')
  const save = useMutation({
    mutationFn: () => call(api.POST('/api/v1/library', { body: { name, kind, version: Number(version), content } })),
    onSuccess: async () => {
      cache.removeQueries({ queryKey: ['library'], type: 'inactive' })
      await cache.invalidateQueries({ queryKey: ['library'] })
      close()
    },
  })
  return (
    <form className="grid gap-4 [&_textarea]:min-h-36" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <DialogTitle>{t('library.new')}</DialogTitle>
      <p className="text-muted-foreground">{t('library.privateHint')}</p>
      <SelectField id="kind" label={t('library.type')} options={kinds.map((value) => ({ value, label: t('library.' + value) }))}
        value={kind} onChange={(v) => setKind(v as Kind)} />
      {initial && <p className="text-sm text-muted-foreground">{t('library.versionHint')}</p>}
      <FormField id="item-name" label={t('library.name')} value={name} onChange={setName} maxLength={100} />
      <FormField id="version" type="number" label={t('library.version')} value={version} onChange={setVersion} />
      <FormField id="content" label={t('library.' + kind)} value={content} onChange={setContent}
        hint={kind.startsWith('mcp_') ? t('library.moduleHint') : t('library.noSecrets')}
        multiline={!kind.startsWith('mcp_')} maxLength={kind === 'pipeline' ? 100000 : 8000} />
      {save.isError && <FormError error={errorText(save.error)} />}
      <Button disabled={save.isPending} type="submit">{t('library.save')}</Button>
    </form>
  )
}

function Install({ item }: { item: Item }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const spaces = useWorkspaces('mine')
  const [space, setSpace] = useState('')
  const [alias, setAlias] = useState('')
  const module = item.kind.startsWith('mcp_')
  const install = useMutation({
    mutationFn: async () => {
      if (item.kind === 'pipeline') return
      await call(api.POST('/api/v1/workspaces/{workspace_id}/resources', {
        params: { path: { workspace_id: Number(space) } },
        body: { name: (item.name.slice(0, 84) + ' v' + item.version), kind: item.kind, content: module ? alias.trim() : item.content },
      }))
      await cache.invalidateQueries({ queryKey: ['resources', Number(space)] })
    },
  })
  if (item.kind === 'pipeline') return (
    <div className="grid gap-2">
      <p>{t('library.pipelineHint')}</p>
      <a className="font-medium text-primary underline" download="pipeline.yaml"
        href={'data:text/plain;charset=utf-8,' + encodeURIComponent(item.content)}>{t('library.download')}</a>
    </div>
  )
  const options = (spaces.data ?? []).filter((s) => workspaceRights(s).editTasks && (!module || s.is_owner))
  return (
    <div className="grid gap-3">
      <p>{t('library.installHint')}</p>
      <SelectField id="install-space" label={t('library.space')} value={space}
        onChange={(v) => { setSpace(v); install.reset() }}
        options={[{ value: '', label: t('library.choose') }, ...options.map((s) => ({ value: String(s.id), label: s.name }))]} />
      {module && <FormField id="module-alias" label={t('library.alias')} hint={t('library.aliasHint')}
        value={alias} onChange={setAlias} />}
      {spaces.isError && <FormError error={errorText(spaces.error)} />}
      {install.isError && <FormError error={errorText(install.error)} />}
      {install.isSuccess && <p role="status">{t('library.installed')}</p>}
      <Button disabled={!space || (module && !alias.trim()) || install.isPending || install.isSuccess}
        onClick={() => install.mutate()}>{t('library.install')}</Button>
    </div>
  )
}

function Shelf({ community }: { community: boolean }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const cache = useQueryClient()
  const [selected, setSelected] = useState<Item | Release>()
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [notice, setNotice] = useState('')
  const [filters, setFilters] = useState<Filters>({ author: '', starred: false, sort: 'recent' })
  const [editingPackage, setEditingPackage] = useState(false)
  const list = useInfiniteQuery({
    queryKey: ['library', me?.id, community, filters],
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam }): Promise<(Item | Release)[]> => {
      const params = { query: { before: pageParam } }
      return community ? call(api.GET('/api/v1/community', { params: { query: { ...filters, before: pageParam } } })) : call(api.GET('/api/v1/library', { params }))
    },
    getNextPageParam: (last) => last.length === 30 ? last.at(-1)?.id : undefined,
  })
  const items = list.data?.pages.flat() ?? []
  function close() {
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
        <p className="max-w-xl text-sm text-muted-foreground">{t(community ? 'library.publicHint' : 'library.privateHint')}</p>
        {!community && <Button onClick={() => setEditing(true)}><Plus />{t('library.new')}</Button>}
      </div>
      {community && <Search filters={filters} change={setFilters} />}
      {notice && <p role="status">{notice}</p>}
      {list.isPending && <p>{t('common.loading')}</p>}
      {list.isError && <FormError error={errorText(list.error)} onRetry={() => void list.refetch()} />}
      {list.isSuccess && !items.length && <p className="rounded-xl border border-dashed p-8 text-center">{t(!community ? 'library.empty' : filters.author || filters.starred ? 'library.noMatch' : 'library.emptyPublic')}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => 'author' in item ? (
          <PackageCard key={item.package_id} item={item} open={() => { setNotice(''); setSelected(item) }}
            onAuthor={(author) => setFilters({ ...filters, author: '@' + author })} />
        ) : (
          <button key={item.id} className="grid min-w-0 content-start gap-3 rounded-xl border bg-card p-5 text-left hover:border-primary"
            onClick={() => { setNotice(''); setSelected(item) }}>
            <span className="flex items-center gap-2 text-sm text-primary"><Boxes size={16} />{t('library.' + item.kind)} · v{item.version}</span>
            <span className="font-heading text-xl font-semibold wrap-anywhere">{item.name}</span>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <LockKeyhole size={15} />{t('library.private')}
            </span>
          </button>
        ))}
      </div>
      {list.hasNextPage && <Button variant="outline" disabled={list.isFetching} onClick={() => void list.fetchNextPage()}>{t('library.more')}</Button>}
      <Dialog open={editing || !!selected} onOpenChange={(open) => { if (!open) close() }}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
          {editing ? <Editor initial={selected} close={close} /> : selected && (
            <>
              <DialogTitle className="pr-8 wrap-anywhere">{'author' in selected ? selected.title : selected.name} · v{selected.version}</DialogTitle>
              <p>{t('library.' + selected.kind)} · {'author' in selected ? t('library.publisher', { author: selected.author, displayName: selected.author_display_name }) : t('library.private')}</p>
              {'author' in selected && selected.description && <p className="whitespace-pre-wrap wrap-anywhere">{selected.description}</p>}
              <pre className="max-h-60 overflow-auto rounded-lg bg-muted p-4 text-sm whitespace-pre-wrap wrap-anywhere">{selected.content}</pre>
              {editingPackage && 'author' in selected ? (
                <PackageEditor item={selected} close={close} />
              ) : confirm ? (
                <>
                  <p>{t(community ? 'library.confirmWithdraw' : 'library.confirm')}</p>
                  <Button disabled={action.isPending} onClick={() => action.mutate(selected.id)}>{t(community ? 'library.withdraw' : 'library.publish')}</Button>
                  <Button variant="outline" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>
                  {action.isError && <FormError error={errorText(action.error)} />}
                </>
              ) : (
                <>
                  <Install item={selected} />
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    <Button variant="outline" onClick={() => setEditing(true)}>{t('mine' in selected && !selected.mine ? 'library.copy' : 'library.revise')}</Button>
                    {'mine' in selected && selected.mine && (
                      <Button variant="outline" onClick={() => setEditingPackage(true)}>{t('library.editPackage')}</Button>
                    )}
                    {(!community || ('mine' in selected && selected.mine)) &&
                      <Button variant="outline" onClick={() => setConfirm(true)}>{t(community ? 'library.withdraw' : 'library.review')}</Button>}
                  </div>
                </>
              )}
            </>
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
      <SelectField id="installed-space" label={t('library.space')} value={id} onChange={setId}
        options={[{ value: '', label: t('library.choose') }, ...(spaces.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} />
      {spaces.isError && <FormError error={errorText(spaces.error)} />}
      {resources.isError && <FormError error={errorText(resources.error)} />}
      {resources.data?.length === 0 && <p>{t('library.none')}</p>}
      {resources.data?.map((r) => (
        <details key={r.id} className="min-w-0 rounded-lg border bg-card p-4 wrap-anywhere">
          <summary className="cursor-pointer">{r.name} · {t('library.' + r.kind)}</summary>
          <p className="mt-3 whitespace-pre-wrap">{r.content}</p>
        </details>
      ))}
    </div>
  )
}

export function LibraryPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState('mine')
  return (
    <section className="grid gap-6">
      <h1 className="flex items-center gap-3 font-heading text-3xl font-semibold"><BookOpen className="text-primary" />{t('nav.library')}</h1>
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList className="max-w-full flex-wrap group-data-horizontal/tabs:h-auto"><TabsTrigger value="mine">{t('library.mine')}</TabsTrigger><TabsTrigger value="workspace">{t('library.see')}</TabsTrigger><TabsTrigger value="community">{t('library.community')}</TabsTrigger></TabsList>
      </Tabs>
      {tab === 'workspace' ? <Installed /> : <Shelf key={tab} community={tab === 'community'} />}
    </section>
  )
}
