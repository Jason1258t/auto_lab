import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useSearchParams } from 'react-router'

import { formatDate } from '@/shared/lib/format'
import { errorText } from '@/shared/api'
import { useSearchTerm } from '@/shared/lib/useSearchTerm'
import { Button, FormError, LoadMore, NativeSelect, EmptyState, NoMatches, SearchBox, TopicCover } from '@/shared/ui'

import { PublicationStats } from './PublicationStats'
import { usePublications } from './model'

export function PublicationList({ publisherId }: { publisherId?: number }) {
  const { t } = useTranslation()
  const search = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  // Two controls can change before the router commits the first navigation.
  const latest = useRef(params)
  useLayoutEffect(() => { latest.current = params }, [params])
  const query = (params.get('q') ?? '').slice(0, 200)
  const compact = params.get('view') === 'list'
  function update(key: string, value: string) {
    const next = new URLSearchParams(latest.current)
    if (value) next.set(key, value)
    else next.delete(key)
    latest.current = next
    setParams(next, { replace: true })
  }
  const location = useLocation()
  const evidence = params.get('evidence') === 'true'
  const sort = params.get('sort') === 'rating' ? 'rating' : 'recent'
  const q = useSearchTerm(query)
  const feed = usePublications(publisherId, q, evidence, sort)
  const results = feed.data ?? []
  const pending = feed.isPending || query.trim() !== q
  function reset() {
    const next = new URLSearchParams(latest.current)
    next.delete('q')
    next.delete('evidence')
    latest.current = next
    setParams(next, { replace: true })
  }
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 basis-full lg:flex-1">
          <SearchBox ref={search} label={t('feed.search')} value={query} change={(text) => update('q', text.slice(0, 200))} />
        </div>
        <Button variant="outline" aria-pressed={evidence} className="aria-pressed:bg-accent aria-pressed:text-primary"
          onClick={() => update('evidence', evidence ? '' : 'true')}>{t('feed.evidence')}</Button>
        <NativeSelect aria-label={t('feed.sort')} value={sort} onChange={(e) => update('sort', e.target.value)}>
          <option value="recent">{t('feed.recent')}</option>
          <option value="rating">{t('feed.top')}</option>
        </NativeSelect>
        <div className="flex divide-x rounded-md border border-input bg-card max-sm:w-full max-sm:[&_button]:flex-1">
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
      {pending && <p>{t('common.loading')}</p>}
      {feed.isError && <FormError error={errorText(feed.error)} onRetry={() => void feed.refetch()} />}
      {!pending && feed.isSuccess && !results.length && (q || evidence
        ? <NoMatches message={t('feed.noMatch')} search={search} reset={reset} />
        : <EmptyState illustration="journals">{t('feed.empty')}</EmptyState>)}
      {!!results.length && !pending && <ul className="divide-y border-y wrap-anywhere">
        {results.map((p) => (
          <li key={p.id}>
            <article className={'group relative grid gap-x-4 gap-y-2 lg:gap-x-8 ' + (compact
              ? 'py-4 md:grid-cols-[10rem_1fr]'
              : 'grid-cols-[1fr_5rem] py-5 sm:grid-cols-[1fr_7rem] md:grid-cols-[10rem_1fr_7rem] md:grid-rows-[auto_1fr]')}>
              <h2 className={'font-serif leading-snug font-semibold tracking-tight col-start-1 md:col-start-2 ' +
                (compact ? 'text-lg' : 'text-xl sm:text-[1.4rem]')}>
                <Link to={`/publications/${p.id}`} state={{ from: location.pathname + location.search }} className="after:absolute after:inset-0 hover:text-primary hover:underline underline-offset-4">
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
                <PublicationStats item={p} />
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
      </ul>}
      {!pending && <LoadMore list={feed} />}
    </div>
  )
}
