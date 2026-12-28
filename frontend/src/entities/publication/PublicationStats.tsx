import { Quote, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Publication } from './model'

export function PublicationStats({ item }: { item: Publication }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
      <span className="inline-flex items-center gap-1">
        <Star size={15} aria-hidden="true" />
        {item.rating_count
          ? t('feed.rating', { score: item.rating_average?.toFixed(1), count: item.rating_count })
          : t('feed.unrated')}
      </span>
      {!!item.quote_count && (
        <span className="inline-flex items-center gap-1">
          <Quote size={14} aria-hidden="true" />{t('feed.quotes', { count: item.quote_count })}
        </span>
      )}
    </div>
  )
}
