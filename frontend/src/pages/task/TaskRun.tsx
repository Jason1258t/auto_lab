import { useTranslation } from 'react-i18next'

import type { LlmCall } from '@/entities/call'
import type { TaskDetail } from '@/entities/task'

import { TaskDesk } from './TaskDesk'

type Props = { task: TaskDetail; calls?: LlmCall[]; hasResult: boolean }

export function TaskRun({ task, calls, hasResult }: Props) {
  const { t } = useTranslation()
  const { status, steps } = task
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
    <div className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2 sm:gap-5 sm:px-5">
      <TaskDesk status={status} step={step?.step_index} callId={calls && (activeCall?.id ?? null)} />
      <div className="grid gap-1.5">
        <p
          role={status === 'failed' ? 'alert' : 'status'}
          aria-atomic="true"
          className={'text-sm font-semibold ' + (status === 'failed' ? 'text-destructive' : '')}
        >
          {step
            ? t(status === 'failed' ? 'task.failedStep' : 'task.runningStep', { n: step.step_index + 1 })
            : t('task.' + note)}
          {step?.step_id && <> · <bdi>{step.step_id}</bdi></>}
          {activeCall && (
            <span className="block font-normal text-muted-foreground sm:inline">
              <span className="hidden sm:inline"> · </span>
              {t('task.modelAttempt', { n: activeCall.attempt })}
            </span>
          )}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {hasResult && <a className="text-link" href="#work-text">{t('task.jumpResult')}</a>}
          {status === 'in_review' && <a className="text-link" href="#review">{t('task.jumpReview')}</a>}
          {step && <a className="text-link" href={`#task-step-${step.step_index}`}>{t('task.jumpStep')}</a>}
          <a className={step ? 'text-link lg:hidden' : 'text-link'} href="#steps">{t('task.jumpSteps')}</a>
        </div>
      </div>
    </div>
  )
}
