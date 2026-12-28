import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { usePipelines } from '@/entities/catalog'
import { catalog, CatalogOrigin, installationKind, useLibrary, workspaceCopyName, type LibraryEntry } from '@/entities/library'
import { useSession } from '@/entities/session'
import { useAddResource, useInputPreview, useModuleCatalog, workspaceRights, type Workspace } from '@/entities/workspace'
import { errorText, type components } from '@/shared/api'
import {
  Button, Dialog, DialogContent, DialogTitle, DialogTrigger, FormError, FormField, SelectField,
} from '@/shared/ui'

type Kind = Slot['kind']
type Slot = components['schemas']['PipelineInputOut']
type Target = { workspace: Workspace; pipelineId?: number; version?: number | null; draftId?: number; source?: string; onAdded?: (id: number) => void }

function LibraryChoice({ community, kind, item, choose }: {
  community: boolean
  kind: Kind
  item?: LibraryEntry
  choose: (item?: LibraryEntry) => void
}) {
  const { t } = useTranslation()
  const { me } = useSession()
  const list = useLibrary(me?.id, community)
  const items = list.data?.pages.flat().filter((entry) => installationKind(entry.kind) === kind) ?? []
  return (
    <>
      <SelectField
        id="resource-item"
        label={t('library.pickItem')}
        value={String(item?.id ?? '')}
        onChange={(id) => choose(items.find((entry) => entry.id === Number(id)))}
        options={[
          { value: '', label: t('library.pickItem') },
          ...items.map((entry) => ({
            value: String(entry.id),
            label: ('author' in entry ? entry.title + ' · @' + entry.author : entry.name)
              + ' · ' + t('library.versionShort', { version: entry.version }),
          })),
        ]}
      />
      {list.isPending && <p>{t('common.loading')}</p>}
      {list.isError && <FormError error={errorText(list.error)} onRetry={() => void list.refetch()} />}
      {list.isSuccess && !items.length && <p>{t('library.noResults')}</p>}
      {list.hasNextPage && (
        <Button type="button" variant="outline" disabled={list.isFetching} onClick={() => void list.fetchNextPage()}>
          {t('library.more')}
        </Button>
      )}
      {item && (
        <div className="grid gap-1">
          {'author' in item && <p>{t('library.publisher', { author: item.author, displayName: item.author_display_name })}</p>}
          <pre className="max-h-40 overflow-auto rounded-lg bg-muted p-3 whitespace-pre-wrap wrap-anywhere">{item.content}</pre>
        </div>
      )}
    </>
  )
}

function ResourceFields({ workspace, slot, done }: { workspace: Workspace; slot: Slot; done: (id: number) => void }) {
  const { t } = useTranslation()
  const [source, setSource] = useState('new')
  const [presetId, setPresetId] = useState('')
  const [item, setItem] = useState<LibraryEntry>()
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const add = useAddResource(workspace.id)
  const module = slot.kind.startsWith('mcp_')
  const presets = slot.kind === 'skill' && slot.name
    ? catalog.filter((entry) => entry.content && entry.name.replace(/ v[1-9]\d*$/, '') === slot.name)
    : []
  const preset = presets.find((entry) => entry.id === presetId)
  const copyName = preset?.name ?? (item ? workspaceCopyName(item, slot.name ?? '') : slot.name ?? name.trim())
  const content = (module ? text : preset?.content ?? item?.content ?? text).trim()
  const tooLong = Array.from(content).length > (slot.max_chars ?? 8000) || Array.from(copyName).length > 100
  const modules = useModuleCatalog(module ? workspace.id : 0)
  const tools = modules.data?.modules.filter((m) => m.kind === slot.kind) ?? []
  const validAlias = !module || tools.some((tool) => tool.alias === content)
  const ready = copyName && content && (source === 'new' || item || preset) && !tooLong && validAlias && !add.isPending

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        // The task dialog can host this dialog. Never submit the task here.
        event.stopPropagation()
        if (ready) add.mutate({ name: copyName, kind: slot.kind, content }, { onSuccess: (row) => done(row.id) })
      }}
    >
      <fieldset className="grid min-w-0 gap-3" disabled={add.isPending}>
        <SelectField
          id="resource-source"
          label={t('library.source')}
          value={source}
          onChange={(value) => {
            setSource(value)
            setPresetId('')
            setItem(undefined)
            setText('')
            add.reset()
          }}
          options={[
            { value: 'new', label: t('library.direct') },
            { value: 'mine', label: t('library.mine') },
            { value: 'community', label: t('library.community') },
            ...(presets.length ? [{ value: 'catalog', label: t('catalog.title') }] : []),
          ]}
        />
        {source === 'catalog' && (
          <SelectField id="catalog-preset" label={t('library.pickItem')} value={presetId} onChange={setPresetId}
            options={[
              { value: '', label: t('library.pickItem') },
              ...presets.map((entry) => ({
                value: entry.id, label: t('catalog.' + entry.id + '.name') + ' · ' + t('library.' + entry.type),
              })),
            ]} />
        )}
        {preset?.source && (
          <div className="grid gap-2 text-sm">
            <p>{t('catalog.check.' + preset.type)}</p>
            <p className="rounded-lg bg-muted p-3">{preset.content}</p>
            <CatalogOrigin entry={preset} />
          </div>
        )}
        {(source === 'mine' || source === 'community') && (
          <LibraryChoice community={source === 'community'} kind={slot.kind} item={item} choose={setItem} />
        )}
        {source === 'new' && !slot.name && (
          <FormField id="resource-name" label={t('library.name')} value={name} onChange={setName} maxLength={100} />
        )}
        {module ? (
          <>
            <SelectField id="resource-tool" label={t('library.alias')} value={text} onChange={setText}
              options={[
                { value: '', label: t('library.chooseModule') },
                ...tools.map((m) => ({ value: m.alias, label: m.alias + ' · ' + m.tool })),
              ]} />
            {modules.isError && <FormError error={errorText(modules.error)} onRetry={() => void modules.refetch()} />}
            {modules.isSuccess && !tools.length && <p>{t('cloud.noServers')}</p>}
          </>
        ) : source === 'new' && (
          <FormField
            id="resource-content"
            label={t('library.' + slot.kind)}
            hint={t('library.noSecrets')}
            value={text}
            onChange={setText}
            multiline
            maxLength={8000}
          />
        )}
        {tooLong && <FormError error={t('library.tooLong')} />}
        {copyName && <strong>{t('library.copyName', { name: copyName })}</strong>}
        <p className="text-sm text-muted-foreground">{t('library.shared', { name: workspace.name })}</p>
        {add.isError && <FormError error={errorText(add.error)} />}
        <Button type="submit" disabled={!ready}>{t('library.install')}</Button>
      </fieldset>
    </form>
  )
}

function ResourceSetup({ workspace, pipelineId, version, draftId, source, done }: Target & { done: (id: number) => void }) {
  const { t } = useTranslation()
  const pipelines = usePipelines()
  const [pipeline, setPipeline] = useState(pipelineId ? String(pipelineId) : '')
  const [input, setInput] = useState('')
  const preview = useInputPreview(workspace.id, Number(pipeline), version, draftId, source)
  const kinds: Kind[] = ['skill', 'context', 'mcp_search', 'mcp_context']
  const slots: Slot[] = !pipeline || preview.data?.format === 1
    ? kinds.map((kind) => ({ kind, name: null, max_chars: null, steps: [], choices: [], required: false }))
    : preview.data?.inputs ?? []
  const options = slots.filter((slot) => workspace.is_owner || !slot.kind.startsWith('mcp_'))
  const index = input || String(Math.max(0, options.findIndex((slot) => slot.kind === 'skill')))
  const selected = options[Number(index)]
  return (
    <>
      <DialogTitle>{t('library.add')}</DialogTitle>
      <SelectField
        id="resource-pipeline"
        label={t('task.pipeline')}
        value={pipeline}
        disabled={!!pipelineId}
        onChange={(value) => {
          setPipeline(value)
          setInput('')
        }}
        options={[
          { value: '', label: t('library.noPipeline') },
          ...(pipelines.data ?? []).filter((p) => p.version_id !== null).map((p) => ({ value: String(p.id), label: p.name })),
        ]}
        hint={!pipeline ? t('library.pipelineHelp') : undefined}
      />
      {pipelines.isError && <FormError error={errorText(pipelines.error)} />}
      {preview.isLoading && <p>{t('common.loading')}</p>}
      {preview.isError && <FormError error={errorText(preview.error)} onRetry={() => void preview.refetch()} />}
      {!workspace.is_owner && <p>{t('library.ownerOnly')}</p>}
      {preview.isSuccess && !options.length && <p>{t('task.noInputs')}</p>}
      {selected && (
        <>
          <SelectField
            id="resource-input"
            label={t(preview.data?.format === 2 ? 'library.slot' : 'library.type')}
            value={index}
            onChange={setInput}
            options={options.map((slot, index) => ({
              value: String(index),
              label: [t('library.' + slot.kind), slot.name].filter(Boolean).join(' · '),
            }))}
            hint={[
              selected.steps.length && t('task.used', { steps: selected.steps.join(', ') }),
              selected.max_chars && t('task.limit', { limit: selected.max_chars }),
            ].filter(Boolean).join(' · ')}
          />
          <ResourceFields key={[pipeline, selected.kind, selected.name].join('/')} workspace={workspace} slot={selected} done={done} />
        </>
      )}
    </>
  )
}

export function AddResourceButton({ workspace, pipelineId, version, draftId, source, onAdded }: Target) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  if (!workspaceRights(workspace).editTasks) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm"><Plus />{t(pipelineId ? 'draft.own' : 'library.add')}</Button>} />
      <DialogContent className="sm:max-w-lg">
        {open && <ResourceSetup source={source} workspace={workspace} pipelineId={pipelineId} draftId={draftId} version={version} done={(id) => {
          setOpen(false)
          onAdded?.(id)
        }} />}
      </DialogContent>
    </Dialog>
  )
}
