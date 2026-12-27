import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useKeyStorage, useAddResource, useModuleCatalog, useRegisterServer, type Workspace } from '@/entities/workspace'
import { api, call, errorText, type components } from '@/shared/api'
import { formatDateTime } from '@/shared/lib/format'
import { Button, FormError, FormField, SelectField } from '@/shared/ui'

type Resource = components['schemas']['ResourceOut']
type Server = components['schemas']['ServerIn']
type Props = { workspace: Workspace; resources: Resource[] }

function OwnServers({ workspace, resources }: Props) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const storage = useKeyStorage()
  const path = { workspace_id: workspace.id }
  const key = ['resources', workspace.id]
  const refresh = () => cache.invalidateQueries({ queryKey: key })
  const servers = useQuery({
    refetchInterval: 15000,
    queryKey: [...key, 'servers'],
    queryFn: () => call(api.GET('/api/v1/workspaces/{workspace_id}/cloud/servers', { params: { path } })),
  })
  const [name, setName] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const [tool, setTool] = useState('')
  const [kind, setKind] = useState<Server['kind']>('mcp_search')
  const [token, setToken] = useState('')
  const [confirm, setConfirm] = useState<number>()
  const register = useRegisterServer(workspace.id, () => {
    setToken('')
    return { name: name.trim(), endpoint: endpoint.trim(), tool: tool.trim(), kind, token: storage.data?.configured && !storage.isError ? token.trim() || null : null }
  })
  const disconnect = useMutation({
    mutationFn: (id: number) => call(api.DELETE('/api/v1/workspaces/{workspace_id}/cloud/servers/{resource_id}', {
      params: { path: { ...path, resource_id: id } },
    })),
    onSuccess: async () => { setConfirm(undefined); await refresh() },
  })
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4">
      <h3 className="font-bold">{t('cloud.own')}</h3>
      {servers.isPending && <p>{t('common.loading')}</p>}
      {servers.isError && <FormError error={errorText(servers.error)} onRetry={() => void servers.refetch()} />}
      {servers.data?.map((server) => {
        const resource = resources.find((r) => r.id === server.resource_id)
        return (
          <div className="grid gap-2 border-b pb-3 wrap-anywhere" key={server.resource_id}>
            <strong>{resource?.name} · {server.tool} {resource && t('library.' + resource.kind)}</strong>
            <p className="text-sm">{server.endpoint} · {t(server.has_token ? 'cloud.bearer' : 'cloud.anonymous')}</p>
            <div className="grid gap-1 text-sm">
              <strong>{t(server.last_response_at ? 'cloud.responded' : 'cloud.unverified')}</strong>
              <p>{t('cloud.attempt', { time: server.last_attempt_at ? formatDateTime(server.last_attempt_at) : t('cloud.never') })}</p>
              {server.last_response_at && <p>{t('cloud.lastReply', { time: formatDateTime(server.last_response_at) })}</p>}
              {server.last_attempt_at && (!server.last_response_at || server.last_attempt_at > server.last_response_at) &&
                <p>{t('cloud.pending')}</p>}
            </div>
            {confirm === server.resource_id && <p>{t('cloud.stopHint')}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="destructive" size="sm" disabled={disconnect.isPending}
                onClick={() => confirm === server.resource_id ? disconnect.mutate(server.resource_id) : setConfirm(server.resource_id)}>
                {t(confirm === server.resource_id ? 'cloud.confirmStop' : 'gateway.disconnect')}
              </Button>
              {confirm === server.resource_id && (
                <Button variant="outline" size="sm" onClick={() => setConfirm(undefined)}>{t('common.cancel')}</Button>
              )}
            </div>
          </div>
        )
      })}
      {disconnect.isError && <FormError error={errorText(disconnect.error)} />}
      {window.isSecureContext === false || storage.data?.secure_origin === false ? <p role="alert">{t('gateway.https')}</p> : (
        <form className="grid gap-3" onSubmit={(e) => {
          e.preventDefault()
          register.mutate(undefined, { onSuccess: () => { setName(''); setTool(''); setEndpoint('') } })
        }}>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <FormField id="mcp-name" label={t('library.name')} value={name} onChange={setName} maxLength={100} />
            <FormField id="mcp-endpoint" label={t('cloud.endpoint')} value={endpoint} type="url"
              hint={t('cloud.endpointHint')} onChange={(v) => { setEndpoint(v); setToken('') }} maxLength={2048} />
            <FormField id="mcp-tool" label={t('cloud.tool')} value={tool} onChange={setTool} maxLength={128} />
            <SelectField id="mcp-kind" label={t('cloud.contract')} value={kind} onChange={(v) => setKind(v as Server['kind'])}
              options={['mcp_search', 'mcp_context'].map((value) => ({ value, label: t('library.' + value) }))}
              hint={t('cloud.' + kind)} />
          </div>
          {storage.data?.configured && !storage.isError ? <FormField id="mcp-token" type="password" autoComplete="new-password" label={t('cloud.token')}
            value={token} required={false} onChange={setToken} maxLength={4096} hint={t('cloud.tokenHint')} /> : <p>{t(storage.isPending ? 'common.loading' : 'cloud.noStorage')}</p>}
          <p className="text-sm text-muted-foreground">{t('cloud.trust')}</p>
          {register.isError && <FormError error={errorText(register.error)} />}
          {register.isSuccess && !name && <p role="status">{t('cloud.registered')}</p>}
          <Button type="submit" className="justify-self-start" disabled={register.isPending || !name.trim() || !endpoint.trim() || !tool.trim()}>
            {t('cloud.register')}
          </Button>
        </form>
      )}
    </section>
  )
}

export function Servers({ workspace, resources }: Props) {
  const { t } = useTranslation()
  const catalog = useModuleCatalog(workspace.id)
  const add = useAddResource(workspace.id)
  return (
    <>
      <div className="grid gap-1 rounded-xl bg-sky p-4">
        <h3 className="font-bold">{t('cloud.builtin')}</h3>
        <p className="text-sm">{t('cloud.search')}</p>
      </div>
      <section className="grid gap-2">
        <h3 className="font-bold">{t('cloud.approved')}</h3>
        {catalog.isPending && <p>{t('common.loading')}</p>}
        {catalog.isError && <FormError error={errorText(catalog.error)} onRetry={() => void catalog.refetch()} />}
        {catalog.data?.modules.length === 0 && <p>{t('cloud.noServers')}</p>}
        {catalog.data?.modules.map(({ alias, tool, kind }) => {
          const installed = resources.some((row) => row.content === alias && row.kind === kind)
          return (
            <div key={alias} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 wrap-anywhere">
              <span>{alias} · {tool} · {t('library.' + kind)}</span>
              {installed ? <strong>{t('cloud.connected')}</strong> : workspace.is_owner && (
                <Button size="sm" disabled={add.isPending} onClick={() => add.mutate({ name: alias, kind, content: alias })}>
                  {t('gateway.connect')}
                </Button>
              )}
            </div>
          )
        })}
        {add.isError && <FormError error={errorText(add.error)} />}
      </section>
      {workspace.is_owner ? <OwnServers workspace={workspace} resources={resources} /> : <p>{t('library.ownerOnly')}</p>}
    </>
  )
}
