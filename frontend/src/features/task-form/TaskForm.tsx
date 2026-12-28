import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { usePipelines } from '@/entities/catalog'
import { useMembers } from '@/entities/member'
import { useSession } from '@/entities/session'
import { taskKeys, type TaskDetail } from '@/entities/task'
import { useInputPreview, type Workspace } from '@/entities/workspace'
import { api, call, errorText, type components } from '@/shared/api'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Button, Dialog, DialogContent, DialogFooter,
  DialogTrigger, FormError, FormField, SelectField,
} from '@/shared/ui'

import { Resources, SharedInputs, type Installer } from './Resources'
import { TaskGuide } from './TaskGuide'
import { useSelection } from './useSelection'
import { useTaskModel } from './TaskModel'

type Props = { workspace: Workspace; addResource: Installer; task?: TaskDetail; copy?: TaskDetail; article?: components['schemas']['SavedArticle']; method?: components['schemas']['Method'] }

function Draft({ workspace, addResource, task, copy, method, article, done, dirty }: Props & { done: () => void; dirty: () => void }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const navigate = useNavigate()
  const { me } = useSession()
  const pipelines = usePipelines()
  const members = useMembers(workspace.id)
  const [params] = useSearchParams()
  const source = task ?? copy
  const model = useTaskModel(workspace.id, source)
  const [title, setTitle] = useState(source?.title ?? method?.title ?? article?.title ?? '')
  const [input, setInput] = useState(source?.input ?? method?.input ?? '')
  const [pipelineId, setPipeline] = useState('')
  const [reviewerId, setReviewer] = useState<string>()
  const options = (pipelines.data ?? []).filter(p => p.version_id != null).map(p => {
    const purpose = t('outcomes.' + p.name, { defaultValue: p.description ?? p.name })
    return { value: String(p.id), label: purpose }
  })
  const original = pipelines.data?.find(p => p.name === (method?.pipeline_name ?? source?.pipeline_name ?? params.get('goal')))
  const pipeline = pipelineId || (original ? String(original.id) : !source && options.length === 1 ? options[0].value : '')
  const selected = pipelines.data?.find(p => String(p.id) === pipeline)
  const version = method?.pipeline_version_id ?? task?.pipeline_version_id ?? selected?.version_id
  const preview = useInputPreview(workspace.id, Number(pipeline), version, task?.id, method?.origin.source)
  const initial = source?.resources ?? []
  const selection = useSelection(workspace, initial, preview.data, !source && !method ? Number(params.get('suggest')) || undefined : undefined)
  const { ids, invalid, resources, get } = selection
  const changed = ids.length !== initial.length || initial.some(r => !ids.includes(r.id))
  const required = preview.data?.inputs.filter(s => s.required && !s.choices.some(id => ids.includes(id))) ?? []
  const people = [
    { value: '', label: t('task.reviewerMe') },
    ...(workspace.owner_id !== null && workspace.owner_id !== me?.id
      ? [{ value: String(workspace.owner_id), label: workspace.owner_display_name ?? '' }] : []),
    ...(members.data ?? []).filter(m => m.user_id !== me?.id).map(m => ({ value: String(m.user_id), label: m.display_name })),
    { value: 'none', label: t('task.nobody') },
  ]
  const previous = method ? '' : source?.reviewer_id === null ? 'none' : String(source?.reviewer_id ?? '')
  const reviewer = reviewerId ?? (people.some(p => p.value === previous) ? previous : '')
  const person = people.find(p => p.value === reviewer)
  const loading = pipelines.isPending || model.loading
  const missing = !options.length ? 'task.noPipelines' : model.empty ? 'task.noModels' : null
  const validPlan = preview.isSuccess && !preview.isFetching && !required.length && !invalid.length &&
    (!ids.length || resources.isSuccess)
  const ready = !!title.trim() && !!input.trim() && (task
    ? (!model.changed || !!model.selection) && (!changed || validPlan)
    : !!model.selection && !!selected && !loading && !missing && validPlan && !!person && (!copy || !members.isPending))

  const save = useMutation({
    mutationFn: async () => {
      const values = method ? { title, input } : { title: title.trim(), input: input.trim() }
      if (task) {
        const body = { ...values, ...(model.changed ? model.selection : {}), ...(changed ? { resource_ids: ids } : {}) }
        await call(api.PATCH('/api/v1/tasks/{task_id}', { params: { path: { task_id: task.id } }, body }))
        await cache.invalidateQueries({ queryKey: taskKeys.detail(task.id) })
      } else if (model.selection && selected) {
        const created = await call(api.POST('/api/v1/workspaces/{workspace_id}/tasks', {
          params: { path: { workspace_id: workspace.id } },
          body: {
            ...values, ...model.selection, origin: method?.origin, based_on_publication_id: article?.id, pipeline_id: selected.id, pipeline_version_id: version,
            ...(ids.length ? { resource_ids: ids } : {}),
            ...(reviewer ? { reviewer_id: reviewer === 'none' ? null : Number(reviewer) } : {}),
          },
        }))
        void navigate('/tasks/' + created.id)
      }
      await cache.invalidateQueries({ queryKey: taskKeys.list(workspace.id) })
    },
    onSuccess: done,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready && !save.isPending) save.mutate()
  }
  const plan = [selected?.name, method?.version_name ?? task?.pipeline_version ?? selected?.version_name].filter(Boolean).join(' ')
  return <form className="grid min-w-0 gap-4 wrap-anywhere" onSubmit={submit} onChangeCapture={dirty}>
    <TaskGuide heading={task ? t('task.editTitle') : t('task.inWorkspace', { name: workspace.name })}
      hasTitle={!!title.trim()} hasInput={!!input.trim()}
      context={task ? { editing: true, pipeline: task.pipeline_name } : {
        pipeline: selected?.name, loading: loading || preview.isLoading, missing, required: required[0],
        previewError: preview.isError, attached: ids.length > 0, model: model.label,
      }} />
    {article && <div className="grid gap-2 rounded-lg bg-sky p-3 text-sm">
      <strong>{t('fork.follow', { title: article.title })}</strong>
      <p>{t('fork.question')}</p>
      <details>
        <summary className="cursor-pointer font-semibold">{t('fork.reviewReport')}</summary>
        <p className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap">{article.text}</p>
      </details>
    </div>}
    {copy && !method && <p className="text-sm">{t('draft.copied')}</p>}
    {method ? <div className="grid gap-1 rounded-lg bg-sky p-3 text-sm">
      <strong>{t('research.pinned', { plan, revision: method.origin.revision })}</strong>
      {!method.input && !copy && <p>{t('research.private')}</p>}
      <p>{t('research.model', { model: method.model ?? t('research.personal') })}</p>
      {!!method.resource_kinds.length && <p>{t('research.resources', { kinds: method.resource_kinds.join(', ') })}</p>}
      <p>{t('research.caution')}</p>
    </div> : task ? <p>{t('draft.pin', { name: task.pipeline_name, version: task.pipeline_version })}</p> :
      <SelectField id="task-pipeline" label={t('draft.purpose')} value={pipeline}
        onChange={setPipeline} options={[...(!pipeline ? [{ value: '', label: t('draft.choose') }] : []), ...options]}
        hint={selected && [plan, selected.description].filter(Boolean).join(' · ')} />}
    {pipelines.isError && <FormError error={errorText(pipelines.error)} onRetry={() => void pipelines.refetch()} />}
    <FormField id="task-title" label={t('task.titleField')} value={title} onChange={setTitle} maxLength={300} />
    <FormField id="task-input" label={t('task.input')} hint={t('task.inputHint')} value={input}
      onChange={setInput} maxLength={20000} multiline />
    {method && !copy && !!method.shared_text.length && preview.data && <SharedInputs workspace={workspace}
      items={method.shared_text} selection={selection} dirty={dirty} />}
    {preview.data && <Resources workspace={workspace} preview={preview.data} selection={selection}
      installer={addResource} pipeline={Number(pipeline)} version={version} draftId={task?.id} dirty={dirty} />}
    {preview.isLoading && <p role="status">{t('common.loading')}</p>}
    {!!required.length && <p role="status">{t('task.missing', {
      names: required.map(s => s.name ?? t('library.' + s.kind)).join(', '),
    })}</p>}
    {model.fields}
    {method?.model && model.label && method.model !== model.label && <p role="status">{t('research.differentModel')}</p>}
    {!task && <SelectField id="task-reviewer" label={t('task.reviewer')} value={person ? reviewer : 'missing'}
      onChange={setReviewer} options={person ? people : [{ value: 'missing', label: t('draft.lost') }, ...people]} />}
    {members.isError && <FormError error={errorText(members.error)} onRetry={() => void members.refetch()} />}
    {!loading && missing && <FormError error={t(missing)} />}
    {model.empty && <Link className="text-link" target="_blank" rel="noopener noreferrer"
      to={'/workspaces/' + workspace.id + '?tab=settings&section=gateways'}>{t('draft.connect')}</Link>}
    {!task && !pipeline && !missing && <p>{t('draft.empty')}</p>}
    {selected && <div className="grid gap-1 rounded-lg bg-sky p-3 text-sm">
      <strong>{t('draft.summary')} · {plan}</strong>
      <p>{model.label ? t('draft.destination', { provider: model.provider, model: model.label }) : t('task.chooseProviderModel')}</p>
      <p>{t('draft.review', { name: person?.label ?? t('draft.lost') })}</p>
      <p>{ids.length ? ids.map(id => get(id)?.name ?? '#' + id).join(', ') : t('draft.noTools')}</p>
      {!!ids.length && <p>{t('library.selectHint')}</p>}
      {selection.search ? <p>{t('draft.custom', { name: selection.search.name })}</p>
        : preview.data?.inputs.some(s => s.kind === 'mcp_search') && <p>{t('draft.search')}</p>}
    </div>}
    {(preview.isError || save.isError) && <>
      <FormError error={errorText(save.error ?? preview.error)} />
      <Button type="button" variant="outline" onClick={async () => {
        save.reset()
        await Promise.all([pipelines.refetch(), cache.invalidateQueries({ queryKey: ['resources', workspace.id] }),
          cache.invalidateQueries({ queryKey: ['catalog', 'models', workspace.id] })])
      }}>{t('task.refreshPlan')}</Button>
    </>}
    <DialogFooter>
      <Button type="submit" disabled={save.isPending || !ready}>{t(task ? 'workspace.save' : 'draft.save')}</Button>
    </DialogFooter>
  </form>
}

function DraftDialog(props: Props) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const suggested = !props.task && !props.copy && !props.method && Number(params.get('suggest')) > 0
  const [open, setOpen] = useState(suggested)
  const [confirm, setConfirm] = useState(false)
  const dirty = useRef(false)
  function close(saved = false) {
    dirty.current = false
    if (suggested && !saved) setParams({}, { replace: true })
    setConfirm(false)
    setOpen(false)
  }
  return <Dialog open={open} onOpenChange={next => {
    if (!next && dirty.current) setConfirm(true)
    else if (!next) close()
    else setOpen(true)
  }}>
    <DialogTrigger render={props.task ? <Button variant="outline">{t('workspace.edit')}</Button>
      : <Button><Plus />{t(props.article ? 'fork.start' : props.method ? 'research.prepare' : props.copy ? 'task.copy' : 'task.create')}</Button>} />
    <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl" initialFocus={method => {
      const target = document.getElementById(props.task || props.method ? 'task-title' : 'task-pipeline')
      return method === 'touch' ? target?.closest<HTMLElement>('[role="dialog"]') : target
    }}>
      {open && <Draft {...props} done={() => close(true)} dirty={() => { dirty.current = true }} />}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('draft.discard')}</AlertDialogTitle>
            <AlertDialogDescription>{t('draft.discardHint')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('draft.keep')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => close()}>{t('draft.lose')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogContent>
  </Dialog>
}

export function CreateTaskButton(props: Omit<Props, 'task'>) {
  return <DraftDialog {...props} />
}

export function EditTaskButton(props: Omit<Props, 'copy'> & { task: TaskDetail }) {
  return <DraftDialog {...props} />
}
