import { ExternalLink } from 'lucide-react'
import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { catalog, CatalogOrigin } from '@/entities/library'
import { useAddResource, useResources, type Workspace } from '@/entities/workspace'
import { errorText, type components } from '@/shared/api'
import { Button, FormError } from '@/shared/ui'

import type { Selection } from './useSelection'

type Preview = components['schemas']['InputPreviewOut']
type Row = components['schemas']['ResourceOut']
export type Installer = (pipelineId: number, done: (id: number) => void, version?: number | null, draftId?: number) => ReactNode

function Compatible({ workspace, preview, selection }: { workspace: Workspace; preview: Preview; selection: Selection }) {
  const { t } = useTranslation()
  const add = useAddResource(workspace.id)
  const entries = catalog.flatMap(item => {
    if (item.endpoint || (!item.content && !item.manifest)) return []
    const manifest = item.manifest
    const input = preview.inputs.find(s => manifest
      ? s.kind === 'context' && s.name === manifest.input && manifest.max_chars <= (s.max_chars ?? 8000)
      : s.kind === 'skill' && s.name === item.name.replace(/ v\d+$/, '') &&
        Array.from(item.content ?? '').length <= (s.max_chars ?? 8000))
    return input ? [{ item, input }] : []
  })
  return <>
    {!entries.length && <p>{t('draft.none')}</p>}
    {entries.map(({ item, input }) => {
      const row = selection.rows.find(r => r.name === item.name)
      const ownerOnly = !!item.manifest && !workspace.is_owner
      const content = item.content ?? JSON.stringify(item.manifest, null, 2)
      const title = t('catalog.' + item.id + '.name')
      return <article className="grid gap-2 rounded-lg border bg-card p-3" key={item.id}>
        <strong>{title} · {t(item.type === 'agent' ? 'catalog.agent' : 'library.' + item.type)}</strong>
        <p>{t('catalog.' + item.id + '.hint')}</p>
        <span className="text-primary">{t('task.used', { steps: input.steps.join(', ') })}</span>
        {item.type === 'agent' && <p>{t('draft.skill')}</p>}
        <details>
          <summary className="cursor-pointer font-medium">{item.name}</summary>
          <pre className="py-2 whitespace-pre-wrap wrap-anywhere">{content}</pre>
          <CatalogOrigin entry={item} />
        </details>
        {row && (row.content !== content || !input.choices.includes(row.id))
          ? <p>{t('draft.collision')}</p>
          : row ? <Button type="button" variant="outline" onClick={() => selection.installed(row.id)}>{t('draft.available')}</Button>
          : ownerOnly ? <p>{t('library.ownerOnly')}</p>
            : <Button type="button" variant="outline" disabled={add.isPending || !selection.resources.isSuccess}
                onClick={() => add.mutate({ name: item.name, content, kind: item.manifest ? 'plugin' : 'skill' },
                  { onSuccess: r => selection.installed(r.id) })}>{t('draft.install', { name: title })}</Button>}
      </article>
    })}
    {preview.inputs.some(s => s.kind === 'mcp_search') && <Link className="text-link" target="_blank" rel="noopener noreferrer"
      to={'/workspaces/' + workspace.id + '?tab=settings&section=mcp'}>{t('draft.mcp')}</Link>}
    {add.isError && <FormError error={errorText(add.error)} />}
  </>
}

export function Resources({ workspace, selection, preview, installer, pipeline, version, draftId, dirty }: {
  dirty: () => void
  workspace: Workspace
  selection: Selection
  preview: Preview
  installer: Installer
  pipeline: number
  version?: number | null
  draftId?: number
}) {
  const { t } = useTranslation()
  const change = (ids: number[]) => { dirty(); selection.change(ids) }
  const { ids, mode, show, resources, rows, get, slot, search, added, invalid } = selection
  const settings = ['plugins', 'mcp', ...(workspace.is_owner ? ['containers'] : []), 'gateways']
  const accepts = preview.format === 1 || preview.inputs.length > 0
  function reason(row: Row) {
    const input = slot(row.id)
    if (preview.format === 2 && !input) {
      const match = preview.inputs.find(s => s.kind === row.kind && s.name === row.name.replace(/ v\d+$/, ''))
      return match?.max_chars && Array.from(row.content).length > match.max_chars
        ? t('draft.tooLong', { limit: match.max_chars }) : t('task.mismatch')
    }
    if (preview.format === 1 && row.kind === 'plugin') return t('task.mismatch')
    const blocker = ids.find(id => id !== row.id && input?.choices.includes(id))
    const occupied = blocker === undefined ? (row.kind === 'mcp_search' && search?.id !== row.id ? search : undefined) : get(blocker)
    if (occupied) return t('draft.taken', { name: occupied.name })
    if (ids.length >= 12 && !ids.includes(row.id)) return t('draft.limit')
  }
  const fresh = added && get(added)
  return <section className="grid min-w-0 gap-3 rounded-lg border bg-muted/40 p-3 text-sm wrap-anywhere">
    <button type="button" className="min-h-9 text-left font-semibold text-primary" aria-expanded={!!mode}
      onClick={() => show(mode ? undefined : 'installed')}>{t('library.attached', { count: ids.length })}</button>
    {ids.length > 0 && <ul className="grid gap-1">
      {ids.map(id => <li key={id} className="flex items-center justify-between gap-2">
        <span className={invalid.includes(id) ? 'text-destructive' : ''}>
          {get(id)?.name ?? t('draft.missing', { id })} {slot(id) && ' · ' + t('task.used', { steps: slot(id)!.steps.join(', ') })}
        </span>
        <Button type="button" variant="ghost" size="sm" aria-label={t('draft.detach', { name: get(id)?.name ?? id })}
          onClick={() => change(ids.filter(value => value !== id))}>{t('draft.detachShort')}</Button>
      </li>)}
    </ul>}
    {invalid.length > 0 && <div role="alert" className="grid gap-2">
      <p>{t('draft.invalid')}</p>
      <Button type="button" variant="outline" onClick={() => change(ids.filter(id => !invalid.includes(id)))}>{t('draft.remove')}</Button>
    </div>}
    {!accepts && <p>{t('task.noInputs')}</p>}
    {accepts && <div className="flex flex-wrap gap-2">
      {(['installed', 'browse'] as const).map(view =>
        <Button key={view} type="button" variant={mode === view ? 'default' : 'outline'} size="sm"
          aria-pressed={mode === view} onClick={() => show(mode === view ? undefined : view)}>
          {t(view === 'installed' ? 'draft.installed' : 'draft.compatible')}
        </Button>)}
      {installer(pipeline, selection.installed, version, draftId)}
    </div>}
    {preview.inputs.length > 0 && <details>
      <summary className="cursor-pointer py-1 font-medium">{t('task.inputs')}</summary>
      <ul className="divide-y">
        {preview.inputs.map((s, i) => <li key={i} className="grid gap-1 py-2">
          <strong>{s.name ?? t('task.any')} · {t('library.' + s.kind)} {s.required && t('task.required')}</strong>
          {s.max_chars && <span>{t('task.limit', { limit: s.max_chars })}</span>}
          <span>{t('task.used', { steps: s.steps.join(', ') })}</span>
        </li>)}
      </ul>
    </details>}
    {resources.isError && <FormError error={errorText(resources.error)} onRetry={() => void resources.refetch()} />}
    {mode && resources.isPending && <p role="status">{t('common.loading')}</p>}
    {mode === 'browse' && accepts && <>
      <p>{t('draft.installHint', { name: workspace.name })}</p>
      <Compatible workspace={workspace} preview={preview} selection={selection} />
    </>}
    {mode === 'installed' && accepts && <>
      {added && resources.isSuccess && !fresh && <p role="status">{t('draft.missing', { id: added })}</p>}
      {fresh && !ids.includes(fresh.id) && <div role="status" className="grid gap-2 rounded-lg bg-sky p-3">
        <strong>{t('draft.added', { name: fresh.name, workspace: workspace.name })}</strong>
        {slot(fresh.id) && <span>{t('task.used', { steps: slot(fresh.id)!.steps.join(', ') })}</span>}
        {reason(fresh) ? <p>{reason(fresh)}</p> :
          <Button type="button" onClick={() => change([...ids, fresh.id])}>{t('draft.use')}</Button>}
      </div>}
      {resources.data?.length === 0 && <p>{t('library.none')}</p>}
      {rows.map(r => {
        const input = slot(r.id)
        const disabled = reason(r)
        return <div key={r.id} className="min-w-0 rounded-lg border bg-card px-3 pb-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={ids.includes(r.id)}
              disabled={!ids.includes(r.id) && !!disabled} aria-describedby={'explain-' + r.id}
              onChange={e => change(e.target.checked ? [...ids, r.id] : ids.filter(id => id !== r.id))} />
            {r.name} · {t('library.' + r.kind)}
          </label>
          <div id={'explain-' + r.id}>
            {disabled && <p>{disabled}</p>}
            {input && <p className="text-primary">{t('task.used', { steps: input.steps.join(', ') })}</p>}
          </div>
          <p className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-muted-foreground">{r.content}</p>
        </div>
      })}
    </>}
    <details>
      <summary className="cursor-pointer py-1 font-medium">{t('draft.tools')}</summary>
      <div className="flex flex-wrap gap-x-4 gap-y-2 py-2">
        {settings.map(section => <Link key={section} to={'/workspaces/' + workspace.id + '?tab=settings&section=' + section}
          className="text-link inline-flex items-center gap-1" target="_blank" rel="noopener noreferrer">
          {t('cloud.' + section)} <ExternalLink size={14} /><span className="sr-only">{t('draft.external')}</span>
        </Link>)}
        <Button type="button" size="sm" variant="outline" onClick={() => { show('installed'); if (mode) void resources.refetch() }}>{t('draft.retry')}</Button>
      </div>
    </details>
  </section>
}

export function SharedInputs({ workspace, items, selection, dirty }: {
  workspace: Workspace
  items: components['schemas']['SharedText'][]
  selection: Selection
  dirty: () => void
}) {
  const { t } = useTranslation()
  const resources = useResources(workspace.id)
  const add = useAddResource(workspace.id)
  function attach(id: number) {
    dirty()
    selection.change(ids => ids.includes(id) ? ids : [...ids, id])
  }
  return <section className="grid gap-2 rounded-lg border p-3 text-sm">
    <strong>{t('research.reviewText')}</strong>
    {items.map(item => {
      const row = resources.data?.find(r => r.name === item.name)
      const collision = row && (row.content !== item.content || row.kind !== item.kind)
      return <details key={item.name}>
        <summary className="cursor-pointer">{item.name} · {t('library.' + item.kind)}</summary>
        <p className="my-2 max-h-48 overflow-auto whitespace-pre-wrap">{item.content}</p>
        {collision ? <p>{t('draft.collision')}</p> : <Button type="button" variant="outline" size="sm"
          disabled={!resources.isSuccess || add.isPending || (row && selection.ids.includes(row.id))}
          onClick={() => row ? attach(row.id) : add.mutate(item, { onSuccess: saved => attach(saved.id) })}>
          {t(row ? 'research.attach' : 'research.install')}
        </Button>}
      </details>
    })}
    {resources.isError && <FormError error={errorText(resources.error)} />}
    {add.isError && <FormError error={errorText(add.error)} />}
  </section>
}
