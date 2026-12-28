import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams } from 'react-router'

import { ForkButton, Research, StudyTools } from '@/widgets/research'
import { usePublication } from '@/entities/publication'
import { useSession } from '@/entities/session'
import { WorkView } from '@/entities/work'
import { RatePublication } from '@/features/rate-publication'
import { RemovePublicationButton } from '@/features/remove-publication'
import { ApiError, errorText } from '@/shared/api'
import { formatDateTime } from '@/shared/lib/format'
import { FormError, MissingPage, TopicCover } from '@/shared/ui'

export function PublicationPage() {
  const { t } = useTranslation()
  const id = Number(useParams().publicationId)
  const { me } = useSession()
  const publication = usePublication(id, me?.id)
  const p = publication.data
  const from = useLocation().state?.from
  const back = typeof from === 'string' && /^\/(feed|publishers\/\d+)(\?|$)/.test(from) ? from : '/feed'
  if (publication.error instanceof ApiError && publication.error.status === 404) {
    return <MissingPage message={t('feed.notFound')} to="/feed" back={t('nav.feed')} />
  }
  return (
    <article className="mx-auto grid max-w-4xl gap-6">
      <Link to={back} className="text-link w-fit"><ArrowLeft size={16} />{back.startsWith('/publishers/') && p ? p.publisher.name : t('nav.feed')}</Link>
      {publication.isPending && <p>{t('common.loading')}</p>}
      {publication.isError && <FormError error={errorText(publication.error)} onRetry={() => void publication.refetch()} />}
      {p && (
        <>
          <header className="grid gap-5">
            <TopicCover title={p.title} description={p.description} className="h-36 rounded-xl sm:h-52" />
            <h1 className="font-serif text-3xl leading-tight font-semibold sm:text-5xl">{p.title}</h1>
            {p.description && <p className="max-w-3xl text-lg leading-relaxed text-muted-foreground">{p.description}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link to={`/publishers/${p.publisher.id}`} className="flex items-center gap-2 font-bold hover:text-primary hover:underline">
                <span aria-hidden="true" className="tone grid size-9 place-items-center rounded-full" data-tone={p.publisher.id % 5}>{p.publisher.name.slice(0, 1)}</span>
                {p.publisher.name}
              </Link>
              <time className="text-sm text-muted-foreground" dateTime={p.published_at}>{formatDateTime(p.published_at)}</time>
            </div>
          </header>
          <RatePublication key={id} item={p} />
          <div className="grid gap-3 justify-items-start">
            <ForkButton key={id} article={p} />
            {!p.method_available && <p className="text-sm text-muted-foreground">{t('fork.onlyResult')}</p>}
          </div>
          <StudyTools key={'tree' + id} source={'publication:' + id} />
          {p.method_available && <Research key={id} source={'publication:' + id} />}
          <WorkView work={p} forReview={false} title={p.title} />
          {me?.is_admin && <div><RemovePublicationButton id={p.id} title={p.title} /></div>}
        </>
      )}
    </article>
  )
}
