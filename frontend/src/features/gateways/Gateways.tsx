import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Link2, Unlink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Link } from 'react-router'

import { useModels } from '@/entities/catalog'
import { useKeyStorage, useWorkspaces, workspaceRights, type Workspace } from '@/entities/workspace'
import { api, call, errorText, type components } from '@/shared/api'
import { Button, FormError, FormField, LoadMore, SelectField } from '@/shared/ui'

type Gateway = components['schemas']['GatewayOut']
type Endpoint = components['schemas']['EndpointOut']

function useRefresh() {
  const cache = useQueryClient()
  return async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['gateways'] }),
      cache.invalidateQueries({ queryKey: ['catalog', 'models'] }),
    ])
  }
}

function KeyForm({ endpoints, gateway }: { endpoints: Endpoint[]; gateway?: Gateway }) {
  const { t } = useTranslation()
  const refresh = useRefresh()
  const [name, setName] = useState('')
  const [endpoint, setEndpoint] = useState(endpoints[0]?.name ?? '')
  const [key, setKey] = useState('')
  const id = 'gateway-' + (gateway?.id ?? 'new')
  const storage = useKeyStorage()
  const target = endpoints.find((e) => e.name === endpoint)
  const save = useMutation({
    // Keep credentials out of the mutation variables and query cache.
    mutationFn: async () => {
      const api_key = key.trim()
      setKey('')
      if (gateway) {
        await call(api.PUT('/api/v1/gateways/{provider_id}/key', {
          params: { path: { provider_id: gateway.id } }, body: { api_key },
        }))
      } else {
        await call(api.POST('/api/v1/gateways', { body: { name: name.trim(), endpoint, api_key } }))
        setName('')
      }
    },
    onSuccess: refresh,
  })
  if (storage.isPending) return <p>{t('common.loading')}</p>
  if (storage.isError) return <FormError error={errorText(storage.error)} onRetry={() => void storage.refetch()} />
  if (!storage.data.configured) return <div className="grid gap-3">
    <p role="status">{t('gateway.offline')}</p>
    <Button variant="outline" disabled={storage.isFetching} onClick={() => void storage.refetch()}>{t('gateway.check')}</Button>
  </div>
  if (!storage.data.secure_origin || window.isSecureContext === false) return <p role="alert">{t('gateway.https')}</p>
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      {!gateway && <>
        <FormField id={id + '-name'} label={t('gateway.name')} value={name} onChange={setName} maxLength={200} />
        <SelectField id={id + '-type'} label={t('gateway.type')} value={endpoint}
          onChange={(v) => { setEndpoint(v); setKey('') }}
          options={endpoints.map((e) => ({ value: e.name, label: e.name + ' · ' + t('gateway.' + e.adapter) }))}
          hint={target?.base_url} />
      </>}
      <FormField id={id + '-key'} label={t('gateway.key')} value={key} type="password"
        autoComplete="new-password" maxLength={4096} onChange={setKey} hint={t('gateway.keyHint')} />
      <Button type="submit" disabled={save.isPending || !key.trim() || (!gateway && !name.trim())}>
        <KeyRound />{t(gateway ? 'gateway.replace' : 'gateway.create')}
      </Button>
      {save.isError && <FormError error={errorText(save.error)} />}
      {save.isSuccess && !key && <p role="status">{t('gateway.saved')}</p>}
    </form>
  )
}

function Models({ gateway, endpoint }: { gateway: Gateway; endpoint?: Endpoint }) {
  const { t } = useTranslation()
  const refresh = useRefresh()
  const [name, setName] = useState('')
  const [context, setContext] = useState('')
  const catalog = useQuery({
    queryKey: ['model-catalog', endpoint?.name],
    queryFn: () => call(api.GET('/api/v1/gateways/catalog', {
      params: { query: { endpoint: endpoint!.name } },
    })),
    enabled: false,
    retry: false,
  })
  const add = useMutation({
    mutationFn: () => call(api.POST('/api/v1/gateways/{provider_id}/models', {
      params: { path: { provider_id: gateway.id } }, body: { name: name.trim(), context_length: Number(context) },
    })),
    onSuccess: async () => { setName(''); setContext(''); await refresh() },
  })
  const id = 'model-' + gateway.id
  return (
    <div className="grid gap-3">
      <h3 className="font-bold">{t('gateway.models')}</h3>
      <ul className="grid gap-1">{gateway.models.map((m) =>
        <li key={m} className="rounded-md bg-muted px-3 py-1 text-sm wrap-anywhere">{m}</li>)}</ul>
      {endpoint?.discover && <Button variant="outline" disabled={catalog.isFetching}
        onClick={() => void catalog.refetch()}>{t('gateway.discover')}</Button>}
      {catalog.isError && <FormError error={errorText(catalog.error)} />}
      {catalog.data && <SelectField id={id+'-catalog'} label={t('gateway.catalog')} value={name}
        options={[{ value: '', label: t('gateway.manual') }, ...catalog.data.map((m) => ({ value: m.name, label: m.name }))]}
        onChange={(v) => { setName(v); setContext(String(catalog.data.find((m) => m.name === v)?.context_length ?? '')) }} />}
      <form className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_9rem_auto]"
        onSubmit={(e) => { e.preventDefault(); add.mutate() }}>
        <FormField id={id} label={t('gateway.model')} value={name} onChange={setName} maxLength={200} />
        <FormField id={id+'-context'} label={t('gateway.context')} value={context} onChange={setContext} type="number" />
        <Button type="submit" variant="secondary" disabled={add.isPending || !name.trim() || Number(context) <= 0}>
          {t('gateway.add')}
        </Button>
      </form>
      {add.isError && <FormError error={errorText(add.error)} />}
    </div>
  )
}

function WorkspaceLinks({ gateway, pending, link }: {
  gateway: Gateway
  pending: boolean
  link: (id: number) => void
}) {
  const { t } = useTranslation()
  const spaces = useWorkspaces('mine')
  const [space, setSpace] = useState('')
  const available = (spaces.data ?? []).filter((s) => workspaceRights(s).editTasks && !gateway.workspace_ids.includes(s.id))
  return (
    <>
      {gateway.workspace_ids.map((id) => (
        <div className="flex flex-wrap items-center justify-between gap-2" key={id}>
          {spaces.data?.find((s) => s.id === id)?.name ?? t('gateway.spaceId', { id })}
          <Button size="sm" variant="outline" disabled={pending} onClick={() => link(id)}>
            <Unlink />{t('gateway.disconnect')}
          </Button>
        </div>
      ))}
      {gateway.has_key ? <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
        <SelectField id={'link-'+gateway.id} label={t('library.space')} value={space} onChange={setSpace}
          options={[{ value: '', label: t('library.choose') }, ...available.map((s) => ({ value: String(s.id), label: s.name }))]} />
        <Button disabled={!space || pending} onClick={() => { link(Number(space)); setSpace('') }}>
          <Link2 />{t('gateway.connect')}
        </Button>
      </div> : <p>{t('gateway.noKey')}</p>}
      <LoadMore list={spaces} />
      {spaces.isError && <FormError error={errorText(spaces.error)} />}
    </>
  )
}

function GatewayCard({ gateway, endpoints, workspace }: { gateway: Gateway; endpoints: Endpoint[]; workspace?: Workspace }) {
  const { t } = useTranslation()
  const refresh = useRefresh()
  const connected = workspace && gateway.workspace_ids.includes(workspace.id)
  const [confirm, setConfirm] = useState(false)
  const link = useMutation({
    mutationFn: async (id: number) => {
      const params = { path: { provider_id: gateway.id, workspace_id: id } }
      if (gateway.workspace_ids.includes(id)) {
        await call(api.DELETE('/api/v1/gateways/{provider_id}/workspaces/{workspace_id}', { params }))
      } else {
        await call(api.PUT('/api/v1/gateways/{provider_id}/workspaces/{workspace_id}', { params }))
      }
    },
    onSuccess: refresh,
  })
  const erase = useMutation({
    mutationFn: () => call(api.DELETE('/api/v1/gateways/{provider_id}/key', {
      params: { path: { provider_id: gateway.id } },
    })),
    onSuccess: async () => { setConfirm(false); await refresh() },
  })
  const endpoint = endpoints.find((e) => e.base_url === gateway.base_url && e.adapter === gateway.adapter)
  return (
    <article className="grid min-w-0 gap-4 rounded-xl border bg-card p-5 wrap-anywhere">
      <div>
        <h2 className="text-xl font-bold">{gateway.name}</h2>
        <p className="text-sm text-muted-foreground">{t('gateway.' + gateway.adapter)} · {gateway.base_url}</p>
      </div>
      {workspace ? <p>{gateway.models.join(', ') || t('gateway.noModels')}</p> : <Models gateway={gateway} endpoint={endpoint} />}
      <section className="grid gap-3 border-t pt-4">
        <h3 className="font-bold">{t('gateway.access')}</h3>
        <p className="text-sm text-muted-foreground">{t('gateway.share')}</p>
        {workspace ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{t(connected ? 'gateway.connected' : 'gateway.disconnected', { name: workspace.name })}</strong>
            <Button variant={connected ? 'outline' : 'default'} disabled={link.isPending || !gateway.has_key}
              onClick={() => link.mutate(workspace.id)}>
              {connected ? <Unlink /> : <Link2 />}{t(connected ? 'gateway.disconnect' : 'gateway.connect')}
            </Button>
          </div>
        ) : <WorkspaceLinks gateway={gateway} pending={link.isPending} link={link.mutate} />}
        {link.isError && <FormError error={errorText(link.error)} />}
      </section>
      {workspace && !gateway.has_key && <p>{t('gateway.noKey')}</p>}
      {!workspace && <details className="border-t pt-4">
        <summary className="mb-3 cursor-pointer font-medium">{t('gateway.manage')}</summary>
        <KeyForm gateway={gateway} endpoints={endpoints} />
        {gateway.has_key && <div className="mt-4 grid gap-2">
          {confirm && <p>{t('gateway.warning')}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={erase.isPending}
              onClick={() => confirm ? erase.mutate() : setConfirm(true)}>
              {t(confirm ? 'gateway.confirm' : 'gateway.erase')}
            </Button>
            {confirm && <Button variant="outline" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>}
          </div>
          {erase.isError && <FormError error={errorText(erase.error)} />}
        </div>}
      </details>}
    </article>
  )
}

function AvailableModels({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const models = useModels(workspace.id)
  const providers = new Map<number, { name: string; models: string[] }>()
  for (const model of models.data ?? []) {
    if (!model.available) continue
    const provider = providers.get(model.provider_id) ?? {
      name: model.provider_name ?? t('task.providerNumber', { id: model.provider_id }), models: [] as string[],
    }
    provider.models.push(model.name)
    providers.set(model.provider_id, provider)
  }
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-5 wrap-anywhere">
      <h3 className="font-bold">{t('gateway.available')}</h3>
      {models.isPending && <p>{t('common.loading')}</p>}
      {models.isError && <FormError error={errorText(models.error)} onRetry={() => void models.refetch()} />}
      {models.isSuccess && !providers.size && <p>{t('task.noModels')}</p>}
      {Array.from(providers, ([id, provider]) => (
        <details key={id}>
          <summary className="cursor-pointer">{provider.name} ({provider.models.length})</summary>
          <ul className="mt-2 text-sm text-muted-foreground">{provider.models.map((name) => <li key={name}>{name}</li>)}</ul>
        </details>
      ))}
    </section>
  )
}

export function Gateways({ workspace }: { workspace?: Workspace }) {
  const { t } = useTranslation()
  const endpoints = useQuery({ queryKey: ['gateway-endpoints'], queryFn: () => call(api.GET('/api/v1/gateways/endpoints')) })
  const mine = useQuery({ queryKey: ['gateways'], queryFn: () => call(api.GET('/api/v1/gateways')) })
  if (mine.isError || endpoints.isError) return <FormError error={errorText(mine.error ?? endpoints.error)} />
  if (!mine.data || !endpoints.data) return <p>{t('common.loading')}</p>
  return (
    <div className="grid min-w-0 gap-4">
      {workspace && <>
        <AvailableModels workspace={workspace} />
        <Link className="text-link" to="/library?tab=gateways">{t('gateway.account')}</Link>
      </>}
      <div className={workspace ? 'grid gap-4' : 'grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]'}>
        {!workspace && <section className="grid min-w-0 gap-4 rounded-xl border bg-card p-5">
          <h2 className="text-xl font-bold">{t('gateway.new')}</h2>
          <KeyForm endpoints={endpoints.data} />
        </section>}
        <div className="grid min-w-0 gap-4">
          {mine.data.length === 0 && <p className="rounded-xl border border-dashed p-6">{t('gateway.empty')}</p>}
          {mine.data.map((g) => <GatewayCard key={g.id} gateway={g} workspace={workspace} endpoints={endpoints.data} />)}
        </div>
      </div>
    </div>
  )
}
