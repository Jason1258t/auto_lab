import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Link2, Unlink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useWorkspaces, workspaceRights } from '@/entities/workspace'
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
  if (window.isSecureContext === false) return <p role="alert">{t('gateway.https')}</p>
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
      <form className="grid items-end gap-3 md:grid-cols-[1fr_9rem_auto]"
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

function GatewayCard({ gateway, endpoints }: { gateway: Gateway; endpoints: Endpoint[] }) {
  const { t } = useTranslation()
  const refresh = useRefresh()
  const spaces = useWorkspaces('mine')
  const [space, setSpace] = useState('')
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
    onSuccess: async () => { setSpace(''); await refresh() },
  })
  const erase = useMutation({
    mutationFn: () => call(api.DELETE('/api/v1/gateways/{provider_id}/key', {
      params: { path: { provider_id: gateway.id } },
    })),
    onSuccess: async () => { setConfirm(false); await refresh() },
  })
  const endpoint = endpoints.find((e) => e.base_url === gateway.base_url && e.adapter === gateway.adapter)
  const available = (spaces.data ?? []).filter((s) => workspaceRights(s).editTasks && !gateway.workspace_ids.includes(s.id))
  return (
    <article className="grid min-w-0 gap-4 rounded-xl border bg-card p-5 wrap-anywhere">
      <div>
        <h2 className="text-xl font-bold">{gateway.name}</h2>
        <p className="text-sm text-muted-foreground">{t('gateway.' + gateway.adapter)} · {gateway.base_url}</p>
      </div>
      <Models gateway={gateway} endpoint={endpoint} />
      <section className="grid gap-3 border-t pt-4">
        <h3 className="font-bold">{t('gateway.access')}</h3>
        <p className="text-sm text-muted-foreground">{t('gateway.share')}</p>
        {gateway.workspace_ids.map((id) => (
          <div className="flex flex-wrap items-center justify-between gap-2" key={id}>
            {spaces.data?.find((s) => s.id === id)?.name ?? t('gateway.spaceId', { id })}
            <Button size="sm" variant="outline" disabled={link.isPending} onClick={() => link.mutate(id)}>
              <Unlink />{t('gateway.disconnect')}
            </Button>
          </div>
        ))}
        {gateway.has_key ? <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
          <SelectField id={'link-'+gateway.id} label={t('library.space')} value={space} onChange={setSpace}
            options={[{ value: '', label: t('library.choose') }, ...available.map((s) => ({ value: String(s.id), label: s.name }))]} />
          <Button disabled={!space || link.isPending} onClick={() => link.mutate(Number(space))}>
            <Link2 />{t('gateway.connect')}
          </Button>
        </div> : <p>{t('gateway.noKey')}</p>}
        <LoadMore list={spaces} />
        {spaces.isError && <FormError error={errorText(spaces.error)} />}
        {link.isError && <FormError error={errorText(link.error)} />}
      </section>
      <details className="border-t pt-4">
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
      </details>
    </article>
  )
}

export function Gateways() {
  const { t } = useTranslation()
  const endpoints = useQuery({ queryKey: ['gateway-endpoints'], queryFn: () => call(api.GET('/api/v1/gateways/endpoints')) })
  const mine = useQuery({ queryKey: ['gateways'], queryFn: () => call(api.GET('/api/v1/gateways')) })
  if (mine.isError || endpoints.isError) return <FormError error={errorText(mine.error ?? endpoints.error)} />
  if (!mine.data || !endpoints.data) return <p>{t('common.loading')}</p>
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[20rem_1fr]">
      <section className="grid min-w-0 gap-4 rounded-xl border bg-card p-5">
        <h2 className="text-xl font-bold">{t('gateway.new')}</h2>
        <KeyForm endpoints={endpoints.data} />
      </section>
      <div className="grid min-w-0 gap-4">
        {mine.data.length === 0 && <p className="rounded-xl border border-dashed p-6">{t('gateway.empty')}</p>}
        {mine.data.map((g) => <GatewayCard key={g.id} gateway={g} endpoints={endpoints.data} />)}
      </div>
    </div>
  )
}
