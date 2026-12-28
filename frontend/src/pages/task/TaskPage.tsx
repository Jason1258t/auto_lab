// One task: what was asked, the result and its review, the steps with
// their model calls (live while the worker runs), and the actions for
// owner and editors.
import { Maximize2, Minimize2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { CallList, useCalls } from '@/entities/call'
import { useMembers } from '@/entities/member'
import { ReviewList, useReviews } from '@/entities/review'
import { ACTIVE, POLL_MS, stepRows, TaskStatusBadge, TaskSteps, useTask, type TaskDetail } from '@/entities/task'
import { useWork, WorkView } from '@/entities/work'
import { useWorkspace, workspaceRights } from '@/entities/workspace'
import { AddResourceButton } from '@/features/workspace-resources'
import { TaskActions } from '@/features/task-actions'
import { PublishButton } from '@/features/publish-work'
import { CreateTaskButton, EditTaskButton } from '@/features/task-form'
import { ChangeReviewer, ReviewForm } from '@/features/task-review'
import { ApiError, errorText } from '@/shared/api'
import { formatDateTime } from '@/shared/lib/format'
import { Button, Card, CardContent, CardHeader, CardTitle, FormError, MissingPage } from '@/shared/ui'

import { Research, sourcePath, StudyTools } from '@/widgets/research'

import { TaskRun } from './TaskRun'

function TaskView({ task }: { task: TaskDetail }) {
  const { t } = useTranslation()
  const [wide, setWide] = useState(false)
  const workspace = useWorkspace(task.workspace_id)
  const space = workspace.data
  const addResource = (pipelineId: number, onAdded: (id: number) => void, version?: number | null, draftId?: number) =>
    space && <AddResourceButton workspace={space} pipelineId={pipelineId} version={version} draftId={draftId} onAdded={onAdded} />
  const rights = workspace.data ? workspaceRights(workspace.data) : null
  const canEdit = rights?.editTasks ?? false
  const [stale, setStale] = useState(false)
  const [history, setHistory] = useState<number>()
  const allows = (action: string) => task.allowed_actions.includes(action) && !workspace.data?.archived_at
  const members = useMembers(task.workspace_id)
  const reviews = useReviews(task.id)
  // The people who can be named on this page: the owner and the members.
  const people = [
    ...(workspace.data?.owner_id != null
      ? [{ id: workspace.data.owner_id, name: workspace.data.owner_display_name ?? '' }]
      : []),
    ...(members.data ?? []).map((m) => ({ id: m.user_id, name: m.display_name })),
  ]
  const nameOf = (id: number | null) =>
    people.find((p) => p.id === id)?.name ?? (id === null ? t('task.nobody') : t('task.userNumber', { id }))
  const canReview = allows('accept')
  const reviewerChangeable = allows('assign')
  const rows = stepRows(task)
  const live = ACTIVE.includes(task.status)
  // Calls exist only after the worker has started the task.
  const calls = useCalls(task.id, live ? POLL_MS : false)
  const revision = history ?? task.work_revision ?? undefined
  const work = useWork(task.id, revision !== undefined, revision)
  const displayed = !work.isError && work.data?.revision === revision ? work.data : null
  const current = displayed && displayed.revision === task.work_revision && !history && !work.isFetching
  const canPublish = current && allows('publish')
  return (
    <>
      <Link to={`/workspaces/${task.workspace_id}`} className="text-link w-fit">
        ← {workspace.data?.name ?? t('nav.workspaces')}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3 [&_svg]:animate-none">
            <h1 className="text-3xl font-bold sm:text-4xl">{task.title}</h1>
            <TaskStatusBadge status={task.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {task.pipeline_name} {task.pipeline_version} · {formatDateTime(task.created_at)}
          </p>
          {canEdit && task.provider_name && task.model_name && (
            <p className="text-sm wrap-anywhere">
              <span className="text-muted-foreground">{task.provider_name}</span> · {task.model_name}
            </p>
          )}
          {reviewerChangeable ? (
            <ChangeReviewer task={task} people={people} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('task.reviewer')}: {nameOf(task.reviewer_id)}
            </p>
          )}
        </div>
        {(canEdit || canPublish) && (
          <div className="flex flex-wrap gap-2">
            {canPublish && <PublishButton task={task} />}
            {workspace.data && allows('copy') && <CreateTaskButton workspace={workspace.data} copy={task} addResource={addResource} />}
            {space && allows('edit') && <EditTaskButton workspace={space} task={task} addResource={addResource} />}
            {canEdit && <TaskActions task={task} />}
          </div>
        )}
      </header>
      {task.origin && <div className="grid gap-1 rounded-lg bg-sky p-3 text-sm">
        {task.origin.source ? <Link className="text-link" to={sourcePath(task.origin.source)}>
          {task.origin.revision === null ? t('fork.based') : t('research.from', { revision: task.origin.revision })}
        </Link> : <strong>{task.origin.revision === null ? t('fork.articleRemoved') : t('research.removed', { revision: task.origin.revision })}</strong>}
        <code className="text-xs break-all">{task.origin.sha256}</code>
      </div>}
      {space && task.status === 'done' && !history && <StudyTools source={'work:' + task.id}
        original={task.origin?.source ?? (task.origin && space.has_snapshot ? 'snapshot:' + task.id : undefined)} />}
      {space && task.status === 'done' && !history && <Research key={task.id} source={'work:' + task.id} task={task} workspace={space} />}
      {task.publication_id && <Link className="text-link" to={'/publications/' + task.publication_id}>{t('task.viewPublication')}</Link>}
      {task.publication_id && canEdit && <p className="text-sm text-muted-foreground">{t('task.publishedLock')}</p>}
      {task.blocked_actions.queue === 'plugin_input' && <p role="alert">
        <strong>{task.resources?.find(r => r.id === task.failure_resource_id)?.name}</strong>{' '}
        {t('errors.plugin_input')}
      </p>}
      {task.blocked_actions.queue === 'model_unavailable' && <p>{t('errors.model_unavailable')}</p>}
      {workspace.isError && <FormError error={errorText(workspace.error)} onRetry={() => void workspace.refetch()} />}
      {reviews.isError && <FormError error={errorText(reviews.error)} onRetry={() => void reviews.refetch()} />}
      <TaskRun task={task} calls={calls.isError ? undefined : calls.data} hasResult={Boolean(displayed)}
        progress={live ? rows : []} />
      <div className={'grid items-start gap-6 ' + (wide ? '' : 'lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]')}>
        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('task.input')}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-base leading-relaxed whitespace-pre-wrap">{task.input}</p>
              {task.resources?.map((r) => (
                <details key={r.id} className="mt-2 text-sm wrap-anywhere">
                  <summary className="cursor-pointer">
                    {r.name} · {t('library.' + r.kind)}
                  </summary>
                  <p className="whitespace-pre-wrap">{r.content}</p>
                </details>
              ))}
            </CardContent>
          </Card>
          {stale && canReview && <p role="alert">{t('errors.stale_revision')}</p>}
          {work.isError && <FormError error={errorText(work.error)} onRetry={() => void work.refetch()} />}
          {task.work_revision && task.work_revision > 1 && (
            <label>{t('task.history')}{' '}
              <select value={history ?? ''} onChange={(e) => setHistory(Number(e.target.value) || undefined)}>
                <option value="">{t('task.latest')}</option>
                {Array.from({ length: task.work_revision - 1 }, (_, i) =>
                  <option key={i} value={i + 1}>{t('task.resultRevision', { n: i + 1 })}</option>)}
              </select>
            </label>
          )}
          {displayed && (
            <section className="grid gap-3">
              <h2 className="font-heading text-2xl font-semibold">{t('work.result')} · {t('task.resultRevision', { n: displayed.revision })}</h2>
              {(history || live || task.status === 'failed') && <p>{t('task.previous')}</p>}
              <WorkView key={displayed.revision} work={displayed} title={task.title} />
            </section>
          )}
          {(task.status === 'in_review' || (reviews.data?.length ?? 0) > 0) && (
            <Card id="review" tabIndex={-1}>
              <CardHeader>
                <CardTitle>{t('review.title')}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {reviews.data && <ReviewList reviews={reviews.data} nameOf={nameOf} />}
                {canReview && current && displayed && <ReviewForm onStale={() => setStale(true)} key={displayed.revision} task={task} revision={displayed.revision} />}
                {task.status === 'in_review' && !canReview && task.blocked_actions.accept === 'forbidden' && (
                  <p className="text-muted-foreground">{t('review.waiting', { name: nameOf(task.reviewer_id) })}</p>
                )}

              </CardContent>
            </Card>
          )}
        </div>
        <Card id="steps" tabIndex={-1}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {t('task.steps')}
              <Button
                className="order-last ml-auto hidden lg:flex"
                size="icon-sm"
                variant="outline"
                title={t(wide ? 'task.compact' : 'task.expand')}
                aria-label={t(wide ? 'task.compact' : 'task.expand')}
                onClick={(e) => {
                  const panel = e.currentTarget.closest('#steps')
                  setWide(!wide)
                  requestAnimationFrame(() => panel?.scrollIntoView({ block: 'start' }))
                }}
              >
                {wide ? <Minimize2 /> : <Maximize2 />}
              </Button>
              {live && <span className="text-xs font-normal text-muted-foreground">{t('task.live')}</span>}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {calls.isError && <FormError error={errorText(calls.error)} onRetry={() => void calls.refetch()} />}
            {rows.length === 0 ? (
              <p className="text-muted-foreground">{t('task.noPlan')}</p>
            ) : (
              <TaskSteps
                steps={rows}
                extra={(step) => (
                  <CallList calls={(calls.data ?? []).filter((c) => c.step_index === step.step_index)} />
                )}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

export function TaskPage() {
  const { t } = useTranslation()
  const id = Number(useParams().taskId)
  const task = useTask(id)
  if (task.error instanceof ApiError && task.error.status === 404) {
    return <MissingPage message={t('task.notFound')} to="/workspaces" back={t('nav.workspaces')} />
  }
  return (
    <section className="grid gap-6">
      {task.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {task.isError && <FormError error={errorText(task.error)} onRetry={() => void task.refetch()} />}
      {task.data && <TaskView key={task.data.id} task={task.data} />}
    </section>
  )
}
