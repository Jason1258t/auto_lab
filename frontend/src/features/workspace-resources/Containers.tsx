import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, Play, Plus, Square } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { api, call, errorText, type components } from '@/shared/api'
import { CopyButton, Button, FormError, FormField, SelectField } from '@/shared/ui'

type Definition = components['schemas']['ContainerIn']
type Deployment = components['schemas']['Deployment']
type Image = components['schemas']['Image']
type Kind = Definition['kind']
const root = '/api/v1/workspaces/{workspace_id}/cloud/containers'
const examples = {
  plugin: 'def run(text):\n    return "\\n".join(dict.fromkeys(text.splitlines()))[:1000]',
  mcp_context: 'def run():\n    return {"text": "Python 3.13, standard library only."}',
  mcp_search: 'def run(query, limit):\n    docs = [{"url": "https://docs.python.org/3/", "title": "Python"}]\n    return {"results": [d for d in docs if query.lower() in d["title"].lower()][:limit]}',
}

type Props = { workspaceId: number; refresh: () => Promise<void> }

function CreateContainer({ workspaceId, images, refresh, close }: Props & { images: Image[]; close: () => void }) {
  const { t } = useTranslation()
  const kinds = (Object.keys(examples) as Kind[]).filter((kind) =>
    images.some((i) => i.kind === kind || i.kind === 'python'))
  const [kind, setKind] = useState<Kind>(kinds[0])
  const [name, setName] = useState('')
  const [tool, setTool] = useState('lookup')
  const [code, setCode] = useState(examples)
  const [input, setInput] = useState('research.survey_terms')
  const [limit, setLimit] = useState('1000')
  const [choice, setChoice] = useState('')
  const options = images.filter((i) => i.kind === kind || i.kind === 'python')
  const image = options.find((i) => i.image_id === choice) ?? options[0]
  const python = image?.kind === 'python'
  const plugin = kind === 'plugin'
  const create = useMutation({
    mutationFn: (body: Definition) => call(api.POST(root, {
      params: { path: { workspace_id: workspaceId } }, body,
    })),
    onSuccess: async () => { await refresh(); close() },
  })
  const valid = name.trim() && image && (!python || code[kind].trim()) && (plugin
    ? /^[\w.-]{1,100}$/.test(input.trim()) && Number.isInteger(+limit) && +limit > 0 && +limit <= 8000
    : /^[\w.-]{1,128}$/.test(tool.trim()))
  return (
    <form className="grid min-w-0 gap-4 rounded-xl border bg-card p-4" onSubmit={(event) => {
      event.preventDefault()
      if (valid) create.mutate({
        name: name.trim(), kind, image_id: image.image_id, source: python ? code[kind] : null,
        ...(plugin ? { manifest: { version: 2, input: input.trim(), max_chars: +limit } } : { tool: tool.trim() }),
      })
    }}>
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <FormField id="container-name" label={t('library.name')} value={name} onChange={setName} maxLength={100} />
        <SelectField id="container-type" label={t('cloud.contract')} value={kind}
          onChange={(v) => { setKind(v as Kind); setChoice('') }}
          options={kinds.map((value) => ({ value, label: t('library.' + value) }))} />
        <SelectField id="container-image" label={t('host.image')} value={image?.image_id ?? ''}
          onChange={setChoice} options={options.map((i) => ({ value: i.image_id,
            label: t(i.kind === 'python' ? 'host.python' : 'host.prepared', { name: i.name }) }))} />
        {plugin ? <>
          <FormField id="container-input" label={t('host.input')} value={input} onChange={setInput}
            hint={t('host.inputHint')} maxLength={100} />
          <FormField id="container-limit" label={t('host.limit')} value={limit} type="number" onChange={setLimit} />
        </> : <FormField id="container-tool" label={t('cloud.tool')} value={tool} onChange={setTool}
          maxLength={128} hint={t('cloud.' + kind)} />}
      </div>
      {python ? <div className="min-w-0 [&_textarea]:min-h-36 [&_textarea]:font-mono [&_textarea]:text-sm">
        <FormField id="container-source" multiline label={t('host.code')} hint={t('host.' + kind)}
          maxLength={65536} value={code[kind]} onChange={(value) => setCode({ ...code, [kind]: value })} />
      </div> : <p className="text-sm">{t(plugin ? 'host.pluginImage' : 'host.mcpImage')}</p>}
      <p className="text-sm text-muted-foreground">{t('host.immutable')}</p>
      {create.isError && <FormError error={errorText(create.error)} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!valid || create.isPending}>{t('host.save')}</Button>
        <Button type="button" variant="outline" onClick={close}>{t('common.cancel')}</Button>
      </div>
    </form>
  )
}

function ContainerRow({ item, workspaceId, refresh, online }: Props & { item: Deployment; online: boolean }) {
  const { t } = useTranslation()
  const [sample, setSample] = useState('')
  const [confirm, setConfirm] = useState(false)
  const params = { path: { workspace_id: workspaceId, resource_id: item.resource_id } }
  const [inspect, setInspect] = useState(false)
  const source = useQuery({
    queryKey: ['container-source', workspaceId, item.resource_id],
    enabled: inspect,
    gcTime: 0,
    queryFn: () => call(api.GET(`${root}/{resource_id}/source`, { params })),
  })
  const test = useMutation({
    mutationFn: () => call(api.POST(`${root}/{resource_id}/test`, { params, body: { text: sample } })),
  })
  const change = useMutation({
    mutationFn: (remove: boolean) => remove
      ? call(api.DELETE('/api/v1/workspaces/{workspace_id}/resources/{resource_id}', { params }))
      : call(api.PUT(`${root}/{resource_id}`, { params, body: { enabled: !item.enabled } })),
    onSuccess: async () => { setConfirm(false); test.reset(); await refresh() },
  })
  const active = item.state === 'running' || item.state === 'ready'
  return (
    <article className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h3 className="flex items-center gap-2 font-semibold wrap-anywhere"><Box className="size-4 shrink-0" />{item.name}</h3>
          <p className="text-sm wrap-anywhere">{t('library.' + item.kind)} · {item.tool ?? item.manifest?.input}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="rounded-full bg-muted px-3 py-1 text-sm">{t('host.' + item.state)}</span>
          <Button size="sm" variant={item.enabled ? 'outline' : 'default'}
            disabled={change.isPending || (!online && !item.enabled) || item.state === 'stopping'}
            onClick={() => change.mutate(false)}>
            {item.enabled ? <Square /> : <Play />}{t(item.enabled ? 'host.stop' : 'host.start')}
          </Button>
          {!item.enabled && <Button size="sm" variant="destructive" disabled={change.isPending}
            onClick={() => confirm ? change.mutate(true) : setConfirm(true)}>
            {t(confirm ? 'cloud.confirmRemove' : 'cloud.remove')}
          </Button>}
          {confirm && <Button variant="outline" size="sm" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>}
        </div>
      </div>
      {item.state === 'failed' && <p role="alert" className="text-sm">{t('host.failure')}</p>}
      {change.isError && <FormError error={errorText(change.error)} />}
      <details className="min-w-0 text-sm" onToggle={(e) => setInspect(e.currentTarget.open)}>
        <summary className="cursor-pointer">{t('host.spec')}</summary>
        <code className="wrap-anywhere">{item.image_id}</code>
        <pre className="max-h-60 overflow-auto whitespace-pre-wrap wrap-anywhere">
          {item.manifest && JSON.stringify(item.manifest, null, 2) + '\n'}{source.data}
        </pre>
        {source.isError && <FormError error={errorText(source.error)} />}
      </details>
      {(active || test.isPending || item.state === 'busy') && <div className="grid min-w-0 gap-2 border-t pt-3">
        {item.kind !== 'mcp_context' && <FormField id={`sample-${item.resource_id}`}
          label={t(item.kind === 'plugin' ? 'host.sample' : 'host.query')} multiline={item.kind === 'plugin'}
          value={sample} onChange={setSample} maxLength={8000} />}
        <Button className="justify-self-start" variant="outline" size="sm"
          disabled={!active || test.isPending} onClick={() => test.mutate()}>{t('host.test')}</Button>
        {test.isError && <FormError error={errorText(test.error)} />}
        {test.isSuccess && <pre className="max-h-56 overflow-auto rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap wrap-anywhere">
          {JSON.stringify(test.data, null, 2)}
        </pre>}
      </div>}
    </article>
  )
}

export function Containers({ workspaceId }: { workspaceId: number }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [adding, setAdding] = useState(false)
  const key = ['resources', workspaceId]
  const refresh = () => cache.invalidateQueries({ queryKey: key })
  const host = useQuery({
    queryKey: [...key, 'containers'],
    queryFn: () => call(api.GET(root, { params: { path: { workspace_id: workspaceId } } })),
    refetchInterval: (q) => q.state.data?.deployments.some((d) => ['starting', 'stopping'].includes(d.state)) ? 1000 : 6000,
    gcTime: 0,
  })
  if (host.isError) return <FormError error={errorText(host.error)} onRetry={() => void host.refetch()} />
  if (!host.data) return <p>{t('common.loading')}</p>
  const { online, images, deployments } = host.data
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky p-4">
        <div className="grid max-w-xl gap-1">
          <h3 className="font-bold">{t(online ? 'host.online' : 'host.offline')}</h3>
          <p className="text-sm">{t(!online ? 'host.unavailable' : images.length ? 'host.limits' : 'host.noImages')}</p>
        </div>
        {(!online || !images.length) && <CopyButton label={t('host.request')} text={t('host.setup', { id: workspaceId })} />}
        {!adding && online && images.length > 0 && <Button onClick={() => setAdding(true)}><Plus />{t('host.add')}</Button>}
      </div>
      {adding && <CreateContainer workspaceId={workspaceId} images={images} refresh={refresh} close={() => setAdding(false)} />}
      {deployments.map((item) => <ContainerRow key={item.resource_id} workspaceId={workspaceId}
        item={item} refresh={refresh} online={online} />)}
      {!adding && online && !deployments.length && <p className="text-sm">{t('host.empty')}</p>}
    </div>
  )
}
