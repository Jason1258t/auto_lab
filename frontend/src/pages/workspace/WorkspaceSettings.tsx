import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Blocks, Box, Cloud, KeyRound, Plug, WandSparkles } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { useResources, type Workspace } from '@/entities/workspace'
import { Gateways } from '@/features/gateways'
import { EditWorkspaceButton } from '@/features/workspace-form'
import { AddResourceButton, Containers, PluginForm, Servers } from '@/features/workspace-resources'
import { api, call, errorText, type components } from '@/shared/api'
import { Button, FormError } from '@/shared/ui'


type Resource = components['schemas']['ResourceOut']

function ResourceRow({ workspace, row }: { workspace: Workspace; row: Resource }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const remove = useMutation({
    mutationFn: () => call(api.DELETE('/api/v1/workspaces/{workspace_id}/resources/{resource_id}', {
      params: { path: { workspace_id: workspace.id, resource_id: row.id } },
    })),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['resources', workspace.id] }),
  })
  return (
    <li className="grid gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <details className="min-w-0 flex-1 basis-52 wrap-anywhere">
          <summary className="cursor-pointer font-semibold">{row.name} · {t('library.' + row.kind)}</summary>
          <pre className="mt-2 max-h-52 overflow-auto rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap wrap-anywhere">
            {row.content}
          </pre>
        </details>
        {workspace.is_owner && (
          <div className="flex flex-wrap gap-2">
            {confirm && <Button size="sm" variant="outline" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>}
            <Button size="sm" variant="destructive" disabled={remove.isPending}
              onClick={() => confirm ? remove.mutate() : setConfirm(true)}>
              {t(confirm ? 'cloud.confirmRemove' : 'cloud.remove')}
            </Button>
          </div>
        )}
      </div>
      {remove.isError && <FormError error={errorText(remove.error)} />}
    </li>
  )
}

export function WorkspaceSettings({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const sections = { skills: WandSparkles, plugins: Blocks, mcp: Plug, ...(workspace.is_owner && { containers: Box }), gateways: KeyRound }
  const section = Object.keys(sections).find((key) => params.get('section') === key) ?? 'skills'
  const resources = useResources(workspace.id)
  const rows = resources.data ?? []
  const visible = rows.filter((row) => {
    if (section === 'skills') return row.kind === 'skill' || row.kind === 'context'
    if (section === 'plugins') return row.kind === 'plugin'
    return row.kind.startsWith('mcp_') && !row.content.startsWith('@') && !row.content.startsWith('!')
  })
  return (
    <section className="panel grid min-w-0 gap-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="section-title flex items-center gap-2"><Cloud className="shrink-0 text-primary" />{t('cloud.title')}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">{t('cloud.intro')}</p>
        </div>
        {workspace.is_owner && <EditWorkspaceButton workspace={workspace} />}
      </header>
      <nav aria-label={t('cloud.title')} className="grid grid-cols-2 gap-2 border-b pb-4 sm:flex sm:flex-wrap max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs max-sm:[&_svg]:hidden">
        {Object.entries(sections).map(([key, Icon]) => (
          <Button key={key} variant={section === key ? 'default' : 'outline'} aria-pressed={section === key}
            onClick={() => setParams({ tab: 'settings', section: key }, { replace: true })}>
            <Icon />{t('cloud.' + key)}
          </Button>
        ))}
      </nav>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t('cloud.' + section + 'Hint')}</p>
        {workspace.is_owner && (section === 'plugins' || section === 'mcp') && (
          <Button variant="outline" size="sm" onClick={() => setParams({ tab: 'settings', section: 'containers' })}>
            <Box />{t('host.manage')}
          </Button>
        )}
        {['skills', 'plugins', 'mcp'].includes(section) && (
          <Link className="text-link" to={`/library?tab=catalog&workspace=${workspace.id}`}>
            {t('catalog.browse')}
          </Link>
        )}
        {section === 'skills' && <AddResourceButton workspace={workspace} />}
      </div>
      {section === 'containers' ? <Containers workspaceId={workspace.id} /> : section === 'gateways' ? <Gateways workspace={workspace} /> : (
        <>
          {section === 'mcp' && <Servers workspace={workspace} resources={rows} />}
          {section === 'plugins' && workspace.is_owner && <PluginForm workspace={workspace} />}
          <section className="grid gap-2">
            <h3 className="font-bold">{t(section === 'mcp' ? 'cloud.installedModules' : 'library.available')}</h3>
            {resources.isPending && <p>{t('common.loading')}</p>}
            {resources.isError && <FormError error={errorText(resources.error)} onRetry={() => void resources.refetch()} />}
            {resources.isSuccess && visible.length === 0 && <p className="text-sm text-muted-foreground">{t('cloud.empty')}</p>}
            <ul className="divide-y">
              {visible.map((row) => <ResourceRow key={row.id} workspace={workspace} row={row} />)}
            </ul>
          </section>
        </>
      )}
    </section>
  )
}
