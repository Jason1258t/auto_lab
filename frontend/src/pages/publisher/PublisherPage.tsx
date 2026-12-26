import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { PublicationList, usePublications, usePublisher } from '@/entities/publication'
import { ApiError, errorText } from '@/shared/api'
import { FormError, LoadMore, PageHeader } from '@/shared/ui'

export function PublisherPage() {
  const { t } = useTranslation()
  const id = Number(useParams().publisherId)
  const publisher = usePublisher(id)
  const publications = usePublications(id)
  return (
    <section className="mx-auto grid max-w-5xl gap-6">
      <Link to="/feed" className="text-link w-fit"><ArrowLeft size={16} />{t('nav.feed')}</Link>
      {publisher.isError &&
        (publisher.error instanceof ApiError && publisher.error.status === 404 ? (
          <p className="text-muted-foreground">{t('feed.publisherNotFound')}</p>
        ) : (
          <FormError error={errorText(publisher.error)} onRetry={() => void publisher.refetch()} />
        ))}
      {publisher.data && (
        <div className="flex items-center gap-5">
          <span aria-hidden="true" className="tone grid size-16 shrink-0 place-items-center rounded-full text-3xl font-bold" data-tone={id % 5}>
            {publisher.data.name.slice(0, 1)}
          </span>
          <PageHeader title={publisher.data.name} description={publisher.data.description} />
        </div>
      )}
      {(publisher.isPending || publications.isPending) && <p>{t('common.loading')}</p>}
      {publications.isError && <FormError error={errorText(publications.error)} onRetry={() => void publications.refetch()} />}
      {publisher.data && publications.data && <PublicationList publications={publications.data} />}
      <LoadMore filters list={publications} />
    </section>
  )
}
