import { BookOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { formatDate } from '@/shared/lib/format'
import { EmptyState } from '@/shared/ui'

import type { WorkListItem } from './model'

export function WorkList({ works }: { works: WorkListItem[] }) {
  const { t } = useTranslation()
  if (!works.length) return <EmptyState icon={BookOpen}>{t('work.empty')}</EmptyState>
  return (
    <ul className="divide-y border-y">
      {works.map((work) => (
        <li key={work.task_id} className="grid gap-2 py-5">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <time dateTime={work.updated_at}>{formatDate(work.updated_at)}</time>
            <span>{t('taskStatus.' + work.task_status)}</span>
          </div>
          <Link to={`/works/${work.task_id}`} className="w-fit font-serif text-xl font-semibold hover:text-primary hover:underline underline-offset-4">
            {work.title}
          </Link>
          {work.summary && <p className="line-clamp-3 max-w-[78ch] leading-relaxed text-muted-foreground">{work.summary}</p>}
        </li>
      ))}
    </ul>
  )
}
