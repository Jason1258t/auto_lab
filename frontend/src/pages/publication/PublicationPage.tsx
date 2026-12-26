import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { usePublication } from '@/entities/publication'
import { useSession } from '@/entities/session'
import { WorkView } from '@/entities/work'
import { RemovePublicationButton } from '@/features/remove-publication'
import { ApiError, errorText } from '@/shared/api'
import { formatDateTime } from '@/shared/lib/format'
import { FormError, TopicCover } from '@/shared/ui'

export function PublicationPage() {
  const { t } = useTranslation()
  const id = Number(useParams().publicationId)
  const publication = usePublication(id)
  const p = publication.data
  const { me } = useSession()
  return (
    <article className="mx-auto grid max-w-4xl gap-6">
      <Link to="/feed" className="text-link w-fit"><ArrowLeft size={16} />{t('nav.feed')}</Link>
      {publication.isPending && <p>{t('common.loading')}</p>}
      {publication.isError &&
        (publication.error instanceof ApiError && publication.error.status === 404 ? (
          <p className="text-muted-foreground">{t('feed.notFound')}</p>
        ) : (
          <FormError error={errorText(publication.error)} onRetry={() => void publication.refetch()} />
        ))}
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
          <WorkView work={p} forReview={false} title={p.title} />
          {me?.is_admin && <div><RemovePublicationButton id={p.id} title={p.title} /></div>}
        </>
      )}
    </article>
  )
}
