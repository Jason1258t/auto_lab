import { CircleCheck, CircleDashed, CirclePause, Clock3, Eye, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TaskStatus } from './model'

const statuses = {
  draft: [CircleDashed, 'bg-muted text-muted-foreground'],
  queued: [Clock3, 'bg-chart-3/10 text-chart-3'],
  running: [LoaderCircle, 'bg-primary/10 text-primary'],
  in_review: [Eye, 'bg-chart-4/10 text-chart-4'],
  done: [CircleCheck, 'bg-chart-2/10 text-chart-2'],
  cancelled: [CirclePause, 'bg-muted text-muted-foreground'],
  failed: [TriangleAlert, 'bg-destructive/10 text-destructive'],
} as const

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useTranslation()
  const [Icon, color] = statuses[status]
  return (
    <span
      className={'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ' + color}
    >
      <Icon aria-hidden="true" size={14} className={status === 'running' ? 'animate-spin' : undefined} />
      {t('taskStatus.' + status)}
    </span>
  )
}
