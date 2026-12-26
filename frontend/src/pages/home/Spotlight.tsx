import { Link } from 'react-router'

import type { Publication } from '@/entities/publication'
import { coverTopic, type CoverTopic } from '@/shared/lib/coverTopic'
import { formatDate } from '@/shared/lib/format'
import { TopicCover } from '@/shared/ui'

// The API orders publications by date. Keep the newest first and prefer
// different illustrations nearby, without reaching far back in the feed.
function highlights(publications: Publication[]) {
  const topics = new Set<CoverTopic>()
  const picks: Publication[] = []
  const repeats: Publication[] = []
  for (const work of publications.slice(0, 12)) {
    const topic = coverTopic(work.title, work.description)
    if (topics.has(topic)) repeats.push(work)
    else {
      topics.add(topic)
      picks.push(work)
    }
    if (picks.length === 4) break
  }
  return [...picks, ...repeats].slice(0, 4)
}

function Story({ work, lead, signedIn }: { work: Publication; lead: boolean; signedIn: boolean }) {
  const Heading = signedIn ? 'h3' : 'h2'
  return (
    <article className={lead
      ? 'group relative grid content-start gap-4 sm:only:grid-cols-2 sm:only:items-center sm:only:gap-8'
      : 'group relative flex items-center justify-between gap-4 py-5 sm:gap-6 lg:first:pt-0 lg:last:pb-0'}>
      <TopicCover title={work.title} description={work.description} className={lead
        ? 'h-[clamp(11rem,21vw,17rem)] w-full'
        : 'order-last aspect-[4/3] w-[28%] max-w-40 shrink-0'} />
      <div className="grid gap-3">
        <Heading className={'font-serif font-semibold tracking-tight ' + (lead
          ? 'text-[clamp(1.6rem,2.55vw,2.25rem)] leading-[1.18]'
          : 'text-lg leading-snug sm:text-[1.3rem]')}>
          <Link to={`/publications/${work.id}`}
            className="line-clamp-3 pb-0.5 after:absolute after:inset-0 hover:text-primary focus-visible:text-primary">
            {work.title}
          </Link>
        </Heading>
        {lead && work.description && (
          <p className="line-clamp-3 leading-relaxed text-muted-foreground">{work.description}</p>
        )}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[0.8125rem]">
          <Link to={`/publishers/${work.publisher.id}`}
            className="relative font-semibold text-primary underline-offset-4 hover:underline">{work.publisher.name}</Link>
          <time className="text-muted-foreground" dateTime={work.published_at}>{formatDate(work.published_at)}</time>
        </div>
      </div>
    </article>
  )
}

export function Spotlight({ publications, signedIn }: { publications: Publication[]; signedIn: boolean }) {
  const picks = highlights(publications)
  if (picks.length <= 2) {
    return (
      <div className={picks.length === 2 ? 'grid gap-8 md:grid-cols-2' : ''}>
        {picks.map((work) => <Story key={work.id} work={work} lead signedIn={signedIn} />)}
      </div>
    )
  }
  const [lead, ...others] = picks
  return (
    <div className="grid gap-5 lg:grid-cols-[1.17fr_1fr] lg:gap-8">
      <Story work={lead} lead signedIn={signedIn} />
      <div className="grid divide-y border-t lg:border-t-0 lg:border-l lg:pl-8">
        {others.map((work) => <Story key={work.id} work={work} lead={false} signedIn={signedIn} />)}
      </div>
    </div>
  )
}
