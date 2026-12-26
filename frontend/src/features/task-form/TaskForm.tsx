// Create a task (a draft), or edit a draft. A draft runs only after
// "Queue" on the task page, so it can be checked first.
import { Plus } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { useModels, usePipelines } from '@/entities/catalog'
import { useMembers } from '@/entities/member'
import { useSession } from '@/entities/session'
import { taskKeys, type TaskDetail } from '@/entities/task'
import { useInputPreview, useResources, type Workspace } from '@/entities/workspace'
import { api, call, errorText, type components } from '@/shared/api'
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
  FormError,
  FormField,
  SelectField,
} from '@/shared/ui'
import { TaskGuide, type GuideContext } from './TaskGuide'

type Values = { title: string; input: string }

// Keep initial focus on the title without opening the keyboard on touch screens.
function initialFocus(method: string) {
  const title = document.getElementById('task-title')
  return method === 'touch' ? title?.closest<HTMLElement>('[role="dialog"]') : title
}

/** Title and task text, the error, and the submit button. The form is
 *  mounted only while the dialog is open, so it starts fresh each time. */
function TaskFormBody(props: {
  title: string
  submitLabel: string
  initial: Values
  guide: GuideContext
  save: (values: Values) => Promise<unknown>
  onDone: () => void
  extra?: ReactNode
  ready?: boolean
}) {
  const { t } = useTranslation()
  const [values, setValues] = useState(props.initial)
  const hasTitle = Boolean(values.title.trim())
  const hasInput = Boolean(values.input.trim())
  const ready = hasTitle && hasInput && props.ready !== false
  const mutation = useMutation({ mutationFn: props.save, onSuccess: props.onDone })
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    mutation.mutate({ title: values.title.trim(), input: values.input.trim() })
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <TaskGuide heading={props.title} context={props.guide} hasTitle={hasTitle} hasInput={hasInput} />
      <FormField
        id="task-title"
        label={t('task.titleField')}
        value={values.title}
        onChange={(title) => setValues((v) => ({ ...v, title }))}
        maxLength={300}
      />
      <FormField
        id="task-input"
        label={t('task.input')}
        hint={t('task.inputHint')}
        value={values.input}
        onChange={(input) => setValues((v) => ({ ...v, input }))}
        maxLength={20000}
        multiline
      />
      {props.extra}
      <FormError error={mutation.isError ? errorText(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending || !ready}>
          {props.submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}

function ResourcePicker({
  id,
  selected,
  change,
  preview,
}: {
  id: number
  selected: number[]
  change: (ids: number[]) => void
  preview?: components['schemas']['InputPreviewOut']
}) {
  const { t } = useTranslation()
  const resources = useResources(id)
  const search = resources.data?.some((r) => r.kind === 'mcp_search' && selected.includes(r.id))
  return (
    <div className="mt-3 grid gap-2 text-sm">
      <p className="text-muted-foreground">{t('library.selectHint')}</p>
      {preview?.format === 2 && (
        <details className="rounded-md bg-card p-3">
          <summary className="font-semibold text-primary">{t('task.inputs')}</summary>
          {preview.inputs.length === 0 && <p>{t('task.noInputs')}</p>}
          <ul className="divide-y">
            {preview.inputs.map((slot, index) => (
              <li key={index} className="grid gap-1 py-2">
                <strong>
                  {slot.name ?? t('task.any')} · {t('library.' + slot.kind)} {slot.required && t('task.required')}
                </strong>
                {slot.max_chars && <span>{t('task.limit', { limit: slot.max_chars })}</span>}
                <span>{t('task.used', { steps: slot.steps.join(', ') })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {resources.isPending && <p>{t('common.loading')}</p>}
      {resources.isError && <FormError error={errorText(resources.error)} onRetry={() => void resources.refetch()} />}
      {resources.data?.length === 0 && <p>{t('library.none')}</p>}
      {resources.data?.map((r) => {
        const input = preview?.inputs.find((slot) => slot.choices.includes(r.id))
        const mismatch = preview?.format === 2 && !input
        const occupied = input?.choices.some((id) => selected.includes(id))
        return (
          <div key={r.id} className="min-w-0 rounded-lg border p-3 wrap-anywhere">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-primary"
                checked={selected.includes(r.id)}
                disabled={
                  !selected.includes(r.id) &&
                  (mismatch || occupied || selected.length >= 12 || (search && r.kind === 'mcp_search'))
                }
                onChange={(e) => change(e.target.checked ? [...selected, r.id] : selected.filter((n) => n !== r.id))}
              />
              {r.name} · {t('library.' + r.kind)}
            </label>
            {mismatch && <p className="mt-1 text-chart-4">{t('task.mismatch')}</p>}
            {input && <p className="mt-1 text-primary">{t('task.used', { steps: input.steps.join(', ') })}</p>}
            <p className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-muted-foreground">{r.content}</p>
          </div>
        )
      })}
    </div>
  )
}

function CreateTaskForm({ workspace, onDone }: { workspace: Workspace; onDone: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { me } = useSession()
  const pipelines = usePipelines()
  const models = useModels(workspace.id)
  const members = useMembers(workspace.id)

  // Only pipelines the worker has synced (they have a version) and
  // global and linked personal models available to this workspace.
  const pipelineOptions = (pipelines.data ?? [])
    .filter((p) => p.version_id !== null)
    .map((p) => ({ value: String(p.id), label: `${p.name} ${p.version_name ?? ''}`.trim() }))
  const modelOptions = (models.data ?? [])
    .filter((m) => m.available)
    .map((m) => ({ value: String(m.id), label: m.provider_name ? `${m.name} · ${m.provider_name}` : m.name }))
  // '' = the backend default: the creator reviews.
  const reviewerOptions = [
    { value: '', label: t('task.reviewerMe') },
    ...(workspace.owner_id !== null && workspace.owner_id !== me?.id
      ? [{ value: String(workspace.owner_id), label: workspace.owner_display_name ?? '' }]
      : []),
    ...(members.data ?? [])
      .filter((m) => m.user_id !== me?.id)
      .map((m) => ({ value: String(m.user_id), label: m.display_name })),
  ]
  const [ids, setIds] = useState<number[]>([])
  const [expanded, setExpanded] = useState(false)
  const [pipelineId, setPipelineId] = useState('')
  const [modelId, setModelId] = useState('')
  const [reviewerId, setReviewerId] = useState('')
  const pipeline = pipelineId || pipelineOptions[0]?.value || ''
  const selectedPipeline = pipelines.data?.find((p) => String(p.id) === pipeline)
  const preview = useInputPreview(workspace.id, Number(pipeline))
  const required =
    preview.data?.inputs.filter((slot) => slot.required && !slot.choices.some((id) => ids.includes(id))) ?? []
  const model = modelId || modelOptions[0]?.value || ''

  const save = async (values: Values) => {
    const created = await call(
      api.POST('/api/v1/workspaces/{workspace_id}/tasks', {
        params: { path: { workspace_id: workspace.id } },
        body: {
          ...values,
          ...(ids.length ? { resource_ids: ids } : {}),
          pipeline_id: Number(pipeline),
          model_id: Number(model),
          ...(reviewerId ? { reviewer_id: Number(reviewerId) } : {}),
        },
      }),
    )
    await queryClient.invalidateQueries({ queryKey: taskKeys.list(workspace.id) })
    void navigate(`/tasks/${created.id}`)
  }
  const loading = pipelines.isPending || models.isPending
  const missing = !pipelineOptions.length ? 'task.noPipelines' : !modelOptions.length ? 'task.noModels' : null
  return (
    <TaskFormBody
      title={t('task.inWorkspace', { name: workspace.name })}
      submitLabel={t('task.create')}
      initial={{ title: '', input: '' }}
      guide={{
        pipeline: selectedPipeline?.name,
        loading: loading || preview.isLoading,
        missing,
        required: required[0],
        previewError: preview.isError,
        attached: ids.length > 0,
        model: modelOptions.find((option) => option.value === model)?.label,
      }}
      save={save}
      onDone={onDone}
      ready={!loading && !missing && !preview.isLoading && !required.length}
      extra={
        <>
          <SelectField
            id="task-pipeline"
            label={t('task.pipeline')}
            value={pipeline}
            onChange={(value) => {
              setPipelineId(value)
              setIds([])
            }}
            options={pipelineOptions}
            hint={selectedPipeline?.description ?? undefined}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="task-model"
              label={t('task.model')}
              value={model}
              onChange={setModelId}
              options={modelOptions}
            />
            <SelectField
              id="task-reviewer"
              label={t('task.reviewer')}
              value={reviewerId}
              onChange={setReviewerId}
              options={reviewerOptions}
            />
          </div>
          <details className="rounded-lg border bg-muted/40 p-3" onToggle={(e) => setExpanded(e.currentTarget.open)}>
            <summary className="cursor-pointer font-medium">
              {t('library.attached')} ({ids.length})
            </summary>
            {expanded && preview.isLoading && <p>{t('common.loading')}</p>}
            {expanded && !preview.isLoading && (
              <ResourcePicker preview={preview.data} id={workspace.id} selected={ids} change={setIds} />
            )}
          </details>
          {required.length > 0 && (
            <p role="status">
              {t('task.missing', {
                names: required.map((slot) => slot.name ?? t('library.' + slot.kind)).join(', '),
              })}
            </p>
          )}
          {preview.isError && <p className="text-muted-foreground">{t('task.unavailable')}</p>}
          {!loading && missing && <FormError error={t(missing)} />}
        </>
      }
    />
  )
}

export function CreateTaskButton({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button>
            <Plus />
            {t('task.create')}
          </Button>
        }
      />
      <DialogContent initialFocus={initialFocus} className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        {open && <CreateTaskForm workspace={workspace} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  )
}

export function EditTaskButton({ task }: { task: TaskDetail }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const save = async (values: Values) => {
    await call(api.PATCH('/api/v1/tasks/{task_id}', { params: { path: { task_id: task.id } }, body: values }))
    await queryClient.invalidateQueries({ queryKey: taskKeys.detail(task.id) })
    await queryClient.invalidateQueries({ queryKey: taskKeys.list(task.workspace_id) })
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline">{t('workspace.edit')}</Button>} />
      <DialogContent initialFocus={initialFocus} className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        {open && (
          <TaskFormBody
            title={t('task.editTitle')}
            submitLabel={t('workspace.save')}
            initial={{ title: task.title, input: task.input }}
            guide={{ editing: true, pipeline: task.pipeline_name }}
            save={save}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
