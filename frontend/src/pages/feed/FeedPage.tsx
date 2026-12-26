// The public feed: published works, newest first. Open to everyone.
import { useTranslation } from 'react-i18next'

import { PublicationList, usePublications } from '@/entities/publication'
import { errorText } from '@/shared/api'
import { FormError, LoadMore, PageHeader } from '@/shared/ui'

export function FeedPage() {
  const { t } = useTranslation()
  const feed = usePublications()
  return (
    <section className="mx-auto grid max-w-5xl gap-6">
      <PageHeader title={t('feed.title')} description={t('feed.text')} />
      {feed.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {feed.isError && (
        <FormError error={errorText(feed.error)} onRetry={() => void feed.refetch()} />
      )}
      {feed.data && <PublicationList publications={feed.data} />}
      <LoadMore filters list={feed} />
    </section>
  )
}
