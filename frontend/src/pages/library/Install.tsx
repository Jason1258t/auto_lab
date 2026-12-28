import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { usePipelines } from '@/entities/catalog'
import { installationKind, workspaceCopyName } from '@/entities/library'
import { useAddResource, useInputPreview, useModuleCatalog, useWorkspaces, workspaceRights } from '@/entities/workspace'
import { errorText, type components } from '@/shared/api'
import { Button, FormError, LoadMore, SelectField } from '@/shared/ui'

type Item = components['schemas']['ItemOut']

function MatchInput({
  space,
  item,
  name,
  change,
}: {
  space: number
  item: Item
  name: string
  change: (name: string) => void
}) {
  const { t } = useTranslation()
  const [pipeline, setPipeline] = useState('')
  const pipelines = usePipelines()
  const preview = useInputPreview(space, Number(pipeline))
  const slots =
    preview.data?.inputs.flatMap((s) => {
      if (s.kind !== installationKind(item.kind) || !s.name) return []
      if (s.max_chars !== null && Array.from(item.content.trim()).length > s.max_chars) return []
      if (Array.from(s.name + ' v' + item.version).length > 100) return []
      return [{ value: s.name, label: s.name + ' · ' + s.steps.join(', ') }]
    }) ?? []
  return (
    <div className="grid gap-2 rounded-lg bg-muted p-3">
      <SelectField
        id="install-pipeline"
        label={t('library.match')}
        value={pipeline}
        onChange={(v) => {
          setPipeline(v)
          change('')
        }}
        options={[
          { value: '', label: t('library.original') },
          ...(pipelines.data ?? [])
            .filter((p) => p.version_id !== null)
            .map((p) => ({ value: String(p.id), label: p.name })),
        ]}
      />
      {pipelines.isError && <FormError error={errorText(pipelines.error)} />}
      {preview.isLoading && <p>{t('common.loading')}</p>}
      {preview.isError && <FormError error={errorText(preview.error)} />}
      {preview.data &&
        (preview.data.format === 1 ? (
          <p>{t('library.legacy')}</p>
        ) : slots.length ? (
          <SelectField
            id="install-input"
            label={t('library.input')}
            value={name}
            onChange={change}
            options={[{ value: '', label: t('library.original') }, ...slots]}
          />
        ) : (
          <p>{t('task.noInputs')}</p>
        ))}
    </div>
  )
}

export function Install({ item }: { item: Item }) {
  const { t } = useTranslation()
  const spaces = useWorkspaces('mine')
  const [space, setSpace] = useState('')
  const [alias, setAlias] = useState('')
  const [name, setName] = useState('')
  const copyName = workspaceCopyName(item, name)
  const kind = installationKind(item.kind)
  const module = kind.startsWith('mcp_')
  const install = useAddResource(Number(space))
  const catalog = useModuleCatalog(module ? Number(space) : 0)
  const tools = catalog.data?.modules.filter((m) => m.kind === kind) ?? []
  if (kind === 'pipeline')
    return (
      <div className="grid gap-2">
        <p>{t('library.pipelineHint')}</p>
        <a
          className="font-medium text-primary underline"
          download="pipeline.yaml"
          href={'data:text/plain;charset=utf-8,' + encodeURIComponent(item.content)}
        >
          {t('library.download')}
        </a>
      </div>
    )
  const options = (spaces.data ?? []).filter((s) => workspaceRights(s).editTasks && (!module || s.is_owner))
  return (
    <div className="grid gap-3">
      <p>{t('library.installHint')}</p>
      <fieldset className="grid min-w-0 gap-3" disabled={install.isPending}>
        <SelectField
          id="install-space"
          label={t('library.space')}
          value={space}
          onChange={(v) => {
            setSpace(v)
            setAlias('')
            setName('')
            install.reset()
          }}
          options={[
            { value: '', label: t('library.choose') },
            ...options.map((s) => ({ value: String(s.id), label: s.name })),
          ]}
        />
        <LoadMore list={spaces} />
        {space && !module && !install.isSuccess && (
          <MatchInput key={space} space={Number(space)} item={item} name={name} change={setName} />
        )}
        {space && <p className="text-sm font-bold">{t('library.copyName', { name: copyName })}</p>}
        {module && (
          <>
            <SelectField id="module-alias" label={t('library.alias')} hint={t('library.aliasHint')}
              value={alias} onChange={setAlias} disabled={!space}
              options={[
                { value: '', label: t('library.chooseModule') },
                ...tools.map((m) => ({ value: m.alias, label: m.alias + ' · ' + m.tool })),
              ]} />
            {catalog.isError && <FormError error={errorText(catalog.error)} onRetry={() => void catalog.refetch()} />}
            {catalog.isSuccess && !tools.length && <p>{t('cloud.noServers')}</p>}
          </>
        )}
      </fieldset>
      {spaces.isError && <FormError error={errorText(spaces.error)} />}
      {install.isError && <FormError error={errorText(install.error)} />}
      {install.isSuccess && (
        <div role="status" className="grid gap-2 rounded-xl bg-accent p-3">
          {t('library.installed')}
          <Link className="text-link" to={'/workspaces/' + space + '?suggest=' + install.data.id}>{t('library.startDraft')}</Link>
          <Link className="text-link" to={`/workspaces/${space}`}>
            {t('library.go')} <ArrowRight size={15} />
          </Link>
        </div>
      )}
      <Button
        disabled={!space || (module && !tools.some((tool) => tool.alias === alias)) || install.isPending || install.isSuccess}
        onClick={() => install.mutate({ name: copyName, kind, content: module ? alias.trim() : item.content })}
      >
        {t('library.install')}
      </Button>
    </div>
  )
}
