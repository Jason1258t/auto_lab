import { BookOpen } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { formatDate } from '@/shared/lib/format'
import { Button, EmptyState, NoMatches, SearchBox, TopicCover } from '@/shared/ui'

import type { Publication } from './model'

export function PublicationList({ publications }: { publications: Publication[] }) {
  const { t } = useTranslation()
  const search = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const compact = params.get('view') === 'list'
  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const term = query.trim().toLowerCase()
  const results = publications.filter((p) =>
    [p.title, p.description, p.publisher.name].some((text) => text?.toLowerCase().includes(term)),
  )
  if (!publications.length) return <EmptyState icon={BookOpen}>{t('feed.empty')}</EmptyState>
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox ref={search} label={t('feed.search')} value={query} change={(text) => update('q', text)} />
        <div className="flex divide-x rounded-md border border-input bg-card">
          {['summaries', 'compact'].map((mode) => (
            <Button
              key={mode}
              variant="ghost"
              className="rounded-none border-0 px-4 aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-primary"
              aria-pressed={compact === (mode === 'compact')}
              onClick={() => update('view', mode === 'compact' ? 'list' : '')}
            >
              {t('feed.' + mode)}
            </Button>
          ))}
        </div>
      </div>
      {!results.length && <NoMatches message={t('feed.noMatch')} search={search} reset={() => update('q', '')} />}
      <ul className="divide-y border-y">
        {results.map((p) => (
          <li key={p.id}>
            <article className={'group relative grid gap-x-4 gap-y-2 lg:gap-x-8 ' + (compact
              ? 'py-4 md:grid-cols-[10rem_1fr]'
              : 'grid-cols-[1fr_5rem] py-5 sm:grid-cols-[1fr_7rem] md:grid-cols-[10rem_1fr_7rem] md:grid-rows-[auto_1fr]')}>
              <h2 className={'font-serif leading-snug font-semibold tracking-tight col-start-1 md:col-start-2 ' +
                (compact ? 'text-lg' : 'text-xl sm:text-[1.4rem]')}>
                <Link to={`/publications/${p.id}`} className="after:absolute after:inset-0 hover:text-primary hover:underline underline-offset-4">
                  {p.title}
                </Link>
              </h2>
              <div className="col-start-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm md:row-span-2 md:row-start-1 md:flex-col md:pt-1">
                <time dateTime={p.published_at} className="text-muted-foreground tabular-nums">
                  {formatDate(p.published_at)}
                </time>
                <Link to={`/publishers/${p.publisher.id}`} className="relative font-semibold text-primary hover:underline underline-offset-4">
                  {p.publisher.name}
                </Link>
              </div>
              {!compact && p.description && (
                <p className="col-span-full line-clamp-3 max-w-[78ch] text-[0.975rem] leading-relaxed text-muted-foreground md:col-span-1 md:col-start-2">
                  {p.description}
                </p>
              )}
              {!compact && (
                <TopicCover title={p.title} description={p.description}
                  className="col-start-2 row-span-2 row-start-1 aspect-[4/3] w-full self-center pointer-events-none md:col-start-3" />
              )}
            </article>
          </li>
        ))}
      </ul>
    </div>
  )
}
