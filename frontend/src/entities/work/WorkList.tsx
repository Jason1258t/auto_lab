import { ArrowUpRight, BookOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { formatDate } from '@/shared/lib/format'
import { EmptyState, TopicCover } from '@/shared/ui'

import type { WorkListItem } from './model'

export function WorkList({ works }: { works: WorkListItem[] }) {
  const { t } = useTranslation()
  if (!works.length) return <EmptyState icon={BookOpen}>{t('work.empty')}</EmptyState>
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {works.map((work) => (
        <li key={work.task_id} className="tile group relative grid content-start gap-3 p-5">
          <TopicCover title={work.title} description={work.summary} className="h-28 rounded-lg" />
          <div className="flex items-center justify-between gap-3 text-xs font-semibold text-muted-foreground">
            <span className="inline-flex items-center gap-2"><BookOpen size={16} />{t('taskStatus.' + work.task_status)}</span>
            <time dateTime={work.updated_at}>{formatDate(work.updated_at)}</time>
          </div>
          <Link to={`/works/${work.task_id}`} className="flex justify-between gap-3 font-serif text-lg font-semibold after:absolute after:inset-0 hover:text-primary">
            {work.title}<ArrowUpRight size={18} className="shrink-0 text-muted-foreground" />
          </Link>
          {work.summary && <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{work.summary}</p>}
        </li>
      ))}
    </ul>
  )
}
