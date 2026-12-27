import { Blocks, Bot, ScanSearch, WandSparkles } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { catalog, CatalogOrigin, sources } from '@/entities/library'
import { useAddResource, useRegisterServer, useWorkspaces, workspaceRights } from '@/entities/workspace'
import { errorText } from '@/shared/api'
import {
  Button, Dialog, DialogContent, DialogTitle, FormError, LoadMore, NativeSelect, SearchBox, SelectField,
} from '@/shared/ui'

type Entry = (typeof catalog)[number]
const icons = { skill: WandSparkles, agent: Bot, plugin: Blocks, mcp_search: ScanSearch }

function Details({ entry }: { entry: Entry }) {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const [id, setId] = useState(params.get('workspace') ?? '')
  const spaces = useWorkspaces('mine')
  const ownerOnly = !!(entry.endpoint || entry.manifest)
  const eligible = (spaces.data ?? []).filter((s) => workspaceRights(s).editTasks && (!ownerOnly || s.is_owner))
  const workspace = eligible.find((s) => String(s.id) === id)
  const add = useAddResource(Number(id))
  const connect = useRegisterServer(Number(id), () => ({
    name: entry.name, kind: 'mcp_search', endpoint: entry.endpoint!, tool: entry.tool!, token: null,
  }))
  const action = entry.endpoint ? connect : add
  const insecure = !!entry.endpoint && window.isSecureContext === false
  const content = entry.content ?? JSON.stringify(entry.manifest, null, 2)
  return (
    <>
      <DialogTitle className="pr-8">{t('catalog.' + entry.id + '.name')}</DialogTitle>
      <p>{t('catalog.' + entry.id + '.hint')}</p>
      <p className="rounded-lg bg-sky p-3">{t('catalog.check.' + entry.type)}</p>
      <div className="grid gap-1">
        <strong>{entry.name}</strong>
        <span>{t('catalog.pipelines', { names: entry.pipelines.join(', ') })}</span>
      </div>
      <pre className="max-h-44 overflow-auto rounded-lg bg-muted p-3 whitespace-pre-wrap wrap-anywhere">
        {entry.endpoint ? [entry.endpoint, entry.tool].join('\n') : content}
      </pre>
      <CatalogOrigin entry={entry} />
      {ownerOnly && <p>{t('library.ownerOnly')}</p>}
      {insecure && <p role="alert">{t('gateway.https')}</p>}
      <SelectField id="catalog-workspace" label={t('library.space')} disabled={action.isPending}
        value={workspace ? id : ''} onChange={(v) => { setId(v); action.reset() }}
        options={[
          { value: '', label: t('library.choose') },
          ...eligible.map((s) => ({ value: String(s.id), label: s.name })),
        ]} />
      <LoadMore list={spaces} />
      {spaces.isPending && <p>{t('common.loading')}</p>}
      {spaces.isError && <FormError error={errorText(spaces.error)} onRetry={() => void spaces.refetch()} />}
      {spaces.isSuccess && !eligible.length && !spaces.hasNextPage && <p>{t('catalog.none')}</p>}
      {workspace && <p>{t('library.shared', { name: workspace.name })}</p>}
      {action.isError && <FormError error={errorText(action.error)} />}
      {action.isSuccess ? (
        <div role="status" className="grid gap-1 rounded-lg bg-accent p-3">
          {t('library.installed')}
          {entry.pipelines.map(goal => <Link key={goal} className="text-link"
            to={'/workspaces/' + id + '?goal=' + encodeURIComponent(goal) + '&suggest=' + action.data.id}>
            {t('library.start', { goal: t('outcomes.' + goal) })}
          </Link>)}
          <Link className="text-link" to={`/workspaces/${id}`}>{t('library.go')}</Link>
        </div>
      ) : (
        <Button disabled={!workspace || insecure || action.isPending} onClick={() => {
          if (entry.endpoint) connect.mutate()
          else add.mutate({ name: entry.name, kind: entry.manifest ? 'plugin' : 'skill', content })
        }}>
          {t(entry.endpoint ? 'cloud.register' : 'library.install')}
        </Button>
      )}
    </>
  )
}

export function Catalog() {
  const { t } = useTranslation()
  const [type, setType] = useState('')
  const [query, setQuery] = useState('')
  const [entry, setEntry] = useState<Entry>()
  const items = catalog.filter((item) => {
    const source = item.source ? sources[item.source] : undefined
    const terms = [t('catalog.' + item.id + '.name'), t('catalog.' + item.id + '.hint'),
      item.name, source?.repo, source?.package, ...item.pipelines]
    return (!type || type === item.type) && terms.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  })
  return (
    <div className="grid gap-5">
      <p className="max-w-2xl text-sm text-muted-foreground">{t('catalog.intro')}</p>
      <div className="flex flex-wrap gap-2">
        <SearchBox label={t('catalog.search')} value={query} change={setQuery} />
        <NativeSelect value={type} onChange={(e) => setType(e.target.value)} aria-label={t('library.filter')}>
          <option value="">{t('library.all')}</option>
          {Object.keys(icons).map((key) => <option key={key} value={key}>{t('library.' + key)}</option>)}
        </NativeSelect>
      </div>
      {!items.length && <p role="status">{t('library.noResults')}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => {
          const Icon = icons[item.type as keyof typeof icons]
          return (
            <button key={item.id} className="tile flex min-w-0 flex-col gap-3 p-5 text-left hover:text-primary"
              onClick={() => setEntry(item)}>
              <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                <span className="tone glyph" data-tone={Object.keys(icons).indexOf(item.type)}><Icon size={20} /></span>
                {t('library.' + item.type)}
              </span>
              <span className="font-heading text-xl font-semibold">{t('catalog.' + item.id + '.name')}</span>
              <span className="text-sm leading-relaxed">{t('catalog.' + item.id + '.hint')}</span>
              <span className="mt-auto w-full border-t pt-3 text-xs text-muted-foreground wrap-anywhere">
                {item.source ? sources[item.source].repo : t('catalog.local')}
              </span>
            </button>
          )
        })}
      </div>
      <Dialog open={!!entry} onOpenChange={(open) => { if (!open) setEntry(undefined) }}>
        <DialogContent className="sm:max-w-xl">
          {entry && <Details entry={entry} key={entry.id} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
