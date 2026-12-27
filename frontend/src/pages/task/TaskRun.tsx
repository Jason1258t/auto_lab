import { useTranslation } from 'react-i18next'

import { useState, useEffect } from 'react'
import { Link } from 'react-router'

import { useSession } from '@/entities/session'
import { formatDuration } from '@/shared/lib/format'
import { CopyButton } from '@/shared/ui'
import type { LlmCall } from '@/entities/call'
import type { TaskDetail, TaskStep } from '@/entities/task'

import { TaskDesk } from './TaskDesk'
import styles from './TaskDesk.module.css'

type Props = { task: TaskDetail; calls?: LlmCall[]; hasResult: boolean; progress: TaskStep[] }

function QueueAge({ since }: { since: string }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])
  return <span>{t('task.elapsed', { duration: formatDuration(Math.max(0, Math.floor((now - Date.parse(since)) / 1000))) })}</span>
}

export function TaskRun({ task, calls, hasResult, progress }: Props) {
  const { t } = useTranslation()
  const { me } = useSession()
  const { status, steps } = task
  const done = progress.filter((s) => s.status === 'done').length
  const label = t('task.progress', { done, total: progress.length })
  // On failure the worker resets the interrupted step to pending and saves the reason.
  const step = status === 'failed'
    ? steps.find((s) => s.status === 'pending' && s.summary)
    : status === 'running' ? steps.find((s) => s.status === 'running') : undefined
  // Calls arrive in ID order. A new question in the same step starts at attempt one.
  const call = step && status === 'running'
    ? calls?.findLast((c) => c.step_index === step.step_index)
    : undefined
  const activeCall = call?.status === 'running' || call?.status === 'queued' ? call : undefined

  const note = {
    draft: 'draftNote',
    queued: 'queuedNote',
    running: 'runningNote',
    in_review: 'reviewNote',
    done: 'doneNote',
    failed: 'failedNote',
    cancelled: 'cancelledNote',
  }[status]

  return (
    <div className={styles.run}>
      <TaskDesk status={status} step={step?.step_index} callId={calls && (activeCall?.id ?? null)} />
      <div className="grid gap-1.5">
        <p
          role={status === 'failed' ? 'alert' : 'status'}
          aria-atomic="true"
          className={'font-semibold sm:text-lg ' + (status === 'failed' ? 'text-destructive' : '')}
        >
          {step
            ? t(status === 'failed' ? 'task.failedStep' : 'task.runningStep', { n: step.step_index + 1 })
            : t('task.' + note)}
          {step?.step_id && <> · <bdi>{step.step_id}</bdi></>}
          {activeCall && (
            <span className="block text-sm font-normal text-muted-foreground lg:inline">
              <span className="hidden lg:inline"> · </span>
              {t('task.modelAttempt', { n: activeCall.attempt })}
            </span>
          )}
        </p>
        {task.failure_code && <p>{t('task.failure.' + task.failure_code)}{' '}
          {task.resources?.find((r) => r.id === task.failure_resource_id)?.name}</p>}
        {status === 'queued' && task.queued_at && <QueueAge since={task.queued_at} />}
        {task.wait_reason && <p>{t('task.wait.' + task.wait_reason)}{' '}
          {task.wait_reason === 'paused' && me?.is_admin ? t('task.resumeHint')
            : t(['unknown', 'no_workers', 'no_match', 'paused'].includes(task.wait_reason) ? 'task.askAdmin' : 'task.autoRetry')}</p>}
        {['queued', 'running', 'failed'].includes(status) && <div className="flex flex-wrap items-center gap-3">
          <CopyButton label={t('task.copyId', { id: task.id })} text={String(task.id)} />
          {me?.is_admin && status !== 'failed' && <Link className="text-link" to={'/admin?tab=workers&task=' + task.id}>
            {t('task.placement')}
          </Link>}
        </div>}
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {hasResult && <a className="text-link" href="#work-text">{t('task.jumpResult')}</a>}
          {status === 'in_review' && <a className="text-link" href="#review">{t('task.jumpReview')}</a>}
          {step && <a className="text-link" href={`#task-step-${step.step_index}`}>{t('task.jumpStep')}</a>}
          <a className={step ? 'text-link lg:hidden' : 'text-link'} href="#steps">{t('task.jumpSteps')}</a>
        </div>
      </div>
      {progress.length > 0 && (
        <div className="grid gap-2 text-sm text-muted-foreground max-md:col-span-full max-md:pb-2">
          {label}
          <progress aria-label={label} value={done} max={progress.length} className={styles.progress} />
        </div>
      )}
    </div>
  )
}
