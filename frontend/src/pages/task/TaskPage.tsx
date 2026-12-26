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
import { useSession } from '@/entities/session'
import { ACTIVE, POLL_MS, stepRows, TaskStatusBadge, TaskSteps, useTask, type TaskDetail } from '@/entities/task'
import { useWork, WorkView } from '@/entities/work'
import { useWorkspace, workspaceRights } from '@/entities/workspace'
import { TaskActions } from '@/features/task-actions'
import { PublishButton } from '@/features/publish-work'
import { EditTaskButton } from '@/features/task-form'
import { ChangeReviewer, ReviewForm } from '@/features/task-review'
import { ApiError, errorText } from '@/shared/api'
import { formatDateTime } from '@/shared/lib/format'
import { Alert, AlertDescription, Button, Card, CardContent, CardHeader, CardTitle, FormError } from '@/shared/ui'

function TaskView({ task }: { task: TaskDetail }) {
  const { t } = useTranslation()
  const [wide, setWide] = useState(false)
  const workspace = useWorkspace(task.workspace_id)
  const rights = workspace.data ? workspaceRights(workspace.data) : null
  const canEdit = rights?.editTasks ?? false
  const { me } = useSession()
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
  const canReview = task.status === 'in_review' && (me?.id === task.reviewer_id || (rights?.reviewAny ?? false))
  const reviewerChangeable = canEdit && task.status !== 'done' && task.status !== 'cancelled'
  const rows = stepRows(task)
  const done = rows.filter((s) => s.status === 'done').length
  const progress = t('task.progress', { done, total: rows.length })
  const live = ACTIVE.includes(task.status)
  // Calls exist only after the worker has started the task.
  const calls = useCalls(task.id, live ? POLL_MS : false)
  // A work exists after the write step; asked for only from then on.
  const hasWork =
    task.status === 'in_review' ||
    task.status === 'done' ||
    task.steps.some((s) => s.kind === 'write' && s.status === 'done')
  const work = useWork(task.id, hasWork)
  // Only the owner publishes, and only an accepted work (backend_spec §6).
  const canPublish = Boolean(workspace.data?.is_owner) && task.status === 'done' && Boolean(work.data)
  return (
    <>
      <Link to={`/workspaces/${task.workspace_id}`} className="text-link w-fit">
        ← {workspace.data?.name ?? t('nav.workspaces')}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold sm:text-4xl">{task.title}</h1>
            <TaskStatusBadge status={task.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {task.pipeline_name} {task.pipeline_version} · {formatDateTime(task.created_at)}
          </p>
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
            {canEdit && task.status === 'draft' && <EditTaskButton task={task} />}
            {canEdit && <TaskActions task={task} />}
          </div>
        )}
      </header>
      {workspace.isError && <FormError error={errorText(workspace.error)} onRetry={() => void workspace.refetch()} />}
      {reviews.isError && <FormError error={errorText(reviews.error)} onRetry={() => void reviews.refetch()} />}
      {task.status === 'draft' && (
        <Alert>
          <AlertDescription>{t('task.draftNote')}</AlertDescription>
        </Alert>
      )}
      {task.status === 'failed' && (
        <Alert variant="destructive">
          <AlertDescription>{t('task.failedNote')}</AlertDescription>
        </Alert>
      )}
      <div className={work.data || task.status === 'in_review' ? 'flex flex-wrap gap-4' : 'lg:hidden'}>
        {work.data && (
          <a className="text-link" href="#work-text">
            {t('task.jumpResult')}
          </a>
        )}
        {task.status === 'in_review' && (
          <a className="text-link" href="#review">
            {t('task.jumpReview')}
          </a>
        )}
        <a className="text-link lg:hidden" href="#steps">
          {t('task.jumpSteps')}
        </a>
      </div>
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
          {work.isError && <FormError error={errorText(work.error)} onRetry={() => void work.refetch()} />}
          {work.data && (
            <section className="grid gap-3">
              <h2 className="font-heading text-2xl font-semibold">{t('work.result')}</h2>
              <WorkView work={work.data} title={task.title} />
            </section>
          )}
          {(task.status === 'in_review' || (reviews.data?.length ?? 0) > 0) && (
            <Card id="review" tabIndex={-1}>
              <CardHeader>
                <CardTitle>{t('review.title')}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                {canReview && <ReviewForm task={task} />}
                {task.status === 'in_review' && !canReview && (
                  <p className="text-muted-foreground">{t('review.waiting', { name: nameOf(task.reviewer_id) })}</p>
                )}
                {reviews.data && <ReviewList reviews={reviews.data} nameOf={nameOf} />}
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
            {live && rows.length > 0 && (
              <div className="mb-5 grid gap-2 text-sm text-muted-foreground">
                {progress}
                <progress aria-label={progress} value={done} max={rows.length} className="h-2 w-full accent-primary" />
              </div>
            )}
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
  return (
    <section className="grid gap-6">
      {task.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {task.isError &&
        (task.error instanceof ApiError && task.error.status === 404 ? (
          <p className="text-muted-foreground">{t('task.notFound')}</p>
        ) : (
          <FormError error={errorText(task.error)} onRetry={() => void task.refetch()} />
        ))}
      {task.data && <TaskView key={task.data.id} task={task.data} />}
    </section>
  )
}
