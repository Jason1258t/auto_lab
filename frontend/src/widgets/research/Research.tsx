import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, FlaskConical } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { useSession } from '@/entities/session'
import type { TaskDetail } from '@/entities/task'
import { useWorkspaces, workspaceRights, type Workspace } from '@/entities/workspace'
import { CreateTaskButton } from '@/features/task-form'
import { AddResourceButton } from '@/features/workspace-resources'
import { api, call, errorText, type components } from '@/shared/api'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger, Button, CopyButton,
  FormError, LoadMore, SelectField,
} from '@/shared/ui'

import { sourcePath } from './source'

type Method = components['schemas']['Method']

function ShareInput({ task, method }: { task: TaskDetail; method: Method }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const shared = method.input !== null
  const texts = task.resources?.filter(item => item.kind === 'skill' || item.kind === 'context') ?? []
  const [selected, setSelected] = useState<number[]>([])
  const change = useMutation({
    mutationFn: () => call(api.PUT('/api/v1/tasks/{task_id}/share-input', {
      params: { path: { task_id: task.id } }, body: {
        revision: method.origin.revision, shared: !shared,
        ...(!shared && selected.length ? { resource_ids: selected } : {}),
      },
    })),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['method'] }),
  })
  return <div className="grid gap-2 justify-items-start">
    {shared ? <Button variant="outline" disabled={change.isPending} onClick={() => change.mutate()}>
      {t('research.stop')}
    </Button> : <AlertDialog onOpenChange={open => { if (open) setSelected([]) }}>
      <AlertDialogTrigger render={<Button disabled={change.isPending} variant="outline">{t('research.review')}</Button>} />
      <AlertDialogContent className="max-h-[90svh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('research.review')}</AlertDialogTitle>
          <AlertDialogDescription>{t('research.disclosure')}</AlertDialogDescription>
        </AlertDialogHeader>
        <strong className="wrap-anywhere">{task.title}</strong>
        <p className="max-h-60 overflow-auto rounded-lg bg-muted p-3 whitespace-pre-wrap wrap-anywhere">{task.input}</p>
        {!!texts.length && <fieldset className="grid gap-3 text-sm">
          <legend className="mb-2 font-semibold">{t('research.optional')}</legend>
          {texts.map(item => <label key={item.id} className="grid gap-1">
            <span className="flex items-center gap-2">
              <input type="checkbox" checked={selected.includes(item.id)} onChange={event => setSelected(event.target.checked
                ? [...selected, item.id] : selected.filter(id => id !== item.id))} />
              {item.name} · {t('library.' + item.kind)}
            </span>
            <span className="max-h-32 overflow-auto whitespace-pre-wrap wrap-anywhere">{item.content}</span>
          </label>)}
        </fieldset>}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={() => change.mutate()}>{t('research.share')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
    {change.isError && <FormError error={errorText(change.error)} />}
  </div>
}

function Prepare({ workspace, method, task }: { workspace: Workspace; method: Method; task?: TaskDetail }) {
  const { t } = useTranslation()
  if (!workspaceRights(workspace).editTasks) return <p>{t('research.readOnly')}</p>
  return <div className="grid justify-items-start gap-2">
    <CreateTaskButton workspace={workspace} method={method} copy={task}
      addResource={(pipelineId, onAdded, version) =>
        <AddResourceButton workspace={workspace} pipelineId={pipelineId} version={version}
          source={method.origin.source} onAdded={onAdded} />} />
  </div>
}

function Destination({ method, workspaceId }: { method: Method; workspaceId?: number }) {
  const { t } = useTranslation()
  const id = useId()
  const list = useWorkspaces('mine')
  const [choice, setChoice] = useState('')
  const options = list.data?.filter(w => workspaceRights(w).editTasks && (!method.local_only || workspaceId === w.id)) ?? []
  const current = options.find(w => String(w.id) === choice) ?? (options.length === 1 ? options[0] : undefined)
  return <div className="grid gap-3">
    {list.isPending && <p>{t('common.loading')}</p>}
    {list.isError && <FormError error={errorText(list.error)} onRetry={() => void list.refetch()} />}
    {list.isSuccess && (!options.length
      ? method.local_only ? <p>{t('research.readOnly')}</p> : <Link className="text-link" to="/workspaces">{t('research.create')}</Link>
      : <SelectField id={id} label={t('research.destination')} value={String(current?.id ?? '')} onChange={setChoice}
          options={[...(!current ? [{ value: '', label: t('research.choose') }] : []),
            ...options.map(w => ({ value: String(w.id), label: w.name + ' · #' + w.id }))]} />)}
    <LoadMore list={list} />
    {current && <Prepare key={current.id} workspace={current} method={method} />}
  </div>
}

type Context = { source: string; workspaceId?: number; task?: TaskDetail; workspace?: Workspace }

export function MethodCard({ method, task, workspace, workspaceId }: Omit<Context, 'source'> & { method: Method }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const origin = method.origin
  return <div className="grid min-w-0 gap-4 text-sm wrap-anywhere">
    <div className="grid gap-1">
      <strong className="text-base">{method.pipeline_name} {method.version_name} · {method.model ?? t('research.personal')}</strong>
      <p>{t('research.stats', { revision: origin.revision, sources: method.source_count, quotes: method.quote_count })}</p>
      <p className="text-muted-foreground">{method.steps.join(' → ')}</p>
      {!!method.resource_kinds.length && <p>{t('research.resources', { kinds: method.resource_kinds.join(', ') })}</p>}
    </div>
    <dl className="grid gap-1">
      <dt>{t('research.pipelineHash')}</dt>
      <dd className="font-mono text-xs break-all">{method.pipeline_sha256}</dd>
      <dt>{t('research.resultHash')}</dt>
      <dd className="font-mono text-xs break-all">{origin.sha256}</dd>
    </dl>
    {task?.origin && <p className="font-medium">{t(task.origin.sha256 === origin.sha256 ? 'research.same' : 'research.different')}</p>}
    {method.input !== null ? <details>
      <summary className="cursor-pointer font-semibold">{t('research.shared')}</summary>
      <p className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap">{method.input}</p>
    </details> : <p>{t('research.private')}</p>}
    {method.shared_text.map(item => <details key={item.name}>
      <summary className="cursor-pointer font-semibold">{item.name} · {t('library.' + item.kind)}</summary>
      <p className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap">{item.content}</p>
    </details>)}
    {task && workspace?.visibility === 'public' && workspace.is_owner && !workspace.archived_at && <ShareInput task={task} method={method} />}
    <CopyButton label={t('research.copy')} text={JSON.stringify(method, null, 2)} />
    <p className="border-t pt-3 text-muted-foreground">{t('research.caution')}</p>
    {!me ? <Link className="text-link" to="/login" state={{ from: sourcePath(origin.source) }}>{t('research.login')}</Link>
      : workspace ? <Prepare workspace={workspace} method={method} task={task} />
        : <Destination method={method} workspaceId={workspaceId} />}
  </div>
}

export function Research(props: Context) {
  const { t } = useTranslation()
  const { me } = useSession()
  const [open, setOpen] = useState(false)
  const method = useQuery({
    queryKey: ['method', props.source, me?.id], enabled: open, staleTime: 0, gcTime: 0, retry: false,
    queryFn: () => call(api.GET('/api/v1/methods/{source}', { params: { path: { source: props.source } } })),
  })
  return <section className="panel grid min-w-0 gap-3 p-4">
    <button className="flex items-center gap-2 text-left font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
      <FlaskConical className="size-5 shrink-0 text-primary" />{t('research.title')}
      <ChevronDown className={'ml-auto size-4 shrink-0 ' + (open ? 'rotate-180' : '')} />
    </button>
    {open && (method.isError ? <FormError error={errorText(method.error)} onRetry={() => void method.refetch()} />
      : method.data ? <MethodCard method={method.data} {...props} /> : <p role="status">{t('common.loading')}</p>)}
  </section>
}
