// The public feed: published works, newest first. Open to everyone.
import { useTranslation } from 'react-i18next'

import { Link } from 'react-router'

import { PublicationList } from '@/entities/publication'
import { PageHeader } from '@/shared/ui'

export function FeedPage() {
  const { t } = useTranslation()
  return (
    <section className="mx-auto grid max-w-5xl gap-6">
      <PageHeader title={t('feed.title')} description={t('feed.text')}>
        <div className="flex flex-wrap gap-4">
          <Link className="text-link" to="/labs?scope=free">{t('workspaces.archives')}</Link>
          <Link className="text-link" to="/library?tab=community">{t('feed.tools')}</Link>
        </div>
      </PageHeader>
      <PublicationList />
    </section>
  )
}
