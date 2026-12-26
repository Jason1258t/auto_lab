import { BookOpen, Rows3, LayoutGrid } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { formatDate } from '@/shared/lib/format'
import { Button, EmptyState, SearchBox, TopicCover } from '@/shared/ui'

import type { Publication } from './model'

export function PublicationList({
  publications,
  searchable = false,
}: {
  publications: Publication[]
  searchable?: boolean
}) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const query = searchable ? (params.get('q') ?? '') : ''
  const compact = searchable && params.get('view') === 'list'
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
      {searchable && (
        <div className="flex items-center gap-2">
          <SearchBox label={t('feed.search')} value={query} change={(text) => update('q', text)} />
          <div className="flex rounded-lg border bg-card">
            {[LayoutGrid, Rows3].map((Icon, i) => (
              <Button
                key={i}
                size="icon"
                variant="ghost"
                className="aria-pressed:bg-accent aria-pressed:text-primary"
                aria-pressed={compact === !!i}
                title={t(i ? 'feed.list' : 'feed.grid')}
                aria-label={t(i ? 'feed.list' : 'feed.grid')}
                onClick={() => update('view', i ? 'list' : '')}
              >
                <Icon />
              </Button>
            ))}
          </div>
        </div>
      )}
      {!results.length && <p role="status">{t('feed.noMatch')}</p>}
      <ul className={compact ? 'panel divide-y px-5' : 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'}>
        {results.map((p) => (
          <li
            key={p.id}
            className={'group relative flex ' + (compact ? 'items-center gap-5 py-5' : 'tile flex-col overflow-hidden')}
          >
            <TopicCover
              title={p.title}
              description={p.description}
              className={
                compact
                  ? 'hidden h-20 w-32 shrink-0 rounded-lg sm:block'
                  : 'aspect-[2.5] w-full'
              }
            />
            <article className={'flex flex-1 flex-col gap-3 ' + (compact ? '' : 'p-5')}>
              <h3 className="font-serif text-xl leading-snug font-semibold tracking-[-0.015em]">
                <Link to={`/publications/${p.id}`} className="after:absolute after:inset-0 hover:text-primary">
                  {p.title}
                </Link>
              </h3>
              {p.description && (
                <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{p.description}</p>
              )}
              <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                <Link
                  to={`/publishers/${p.publisher.id}`}
                  className="relative flex items-center gap-2 text-sm font-bold hover:text-primary hover:underline"
                >
                  <span
                    aria-hidden="true"
                    className="tone grid size-7 shrink-0 place-items-center rounded-full"
                    data-tone={p.publisher.id % 5}
                  >
                    {p.publisher.name.slice(0, 1)}
                  </span>
                  {p.publisher.name}
                </Link>
                <time dateTime={p.published_at} className="text-muted-foreground">
                  {formatDate(p.published_at)}
                </time>
              </footer>
            </article>
          </li>
        ))}
      </ul>
    </div>
  )
}
