import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { PublicationStats, type PublicationDetail } from '@/entities/publication'
import { useSession } from '@/entities/session'
import { api, call, errorText } from '@/shared/api'
import { Button, FormError } from '@/shared/ui'

export function RatePublication({ item }: { item: PublicationDetail }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const cache = useQueryClient()
  const rate = useMutation({
    mutationFn: (score: number | null) => {
      const params = { path: { publication_id: item.id } }
      return score === null
        ? call(api.DELETE('/api/v1/publications/{publication_id}/rating', { params }))
        : call(api.PUT('/api/v1/publications/{publication_id}/rating', { params, body: { score } }))
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['publications'] }),
  })
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 border-y py-3">
      <div aria-live="polite"><PublicationStats item={item} /></div>
      {!me ? (
        <Link className="text-link" to="/login" state={{ from: `/publications/${item.id}` }}>{t('feed.login')}</Link>
      ) : item.can_rate && (
        <fieldset className="flex flex-wrap items-center gap-1" disabled={rate.isPending}>
          <legend className="sr-only">{t('feed.rate')}</legend>
          <span className="mr-2 text-sm">{t('feed.rate')}</span>
          {[1, 2, 3, 4, 5].map((score) => (
            <Button key={score} variant="ghost" className="size-9 p-0" aria-pressed={score === item.my_rating}
              aria-label={t('feed.score', { score })} onClick={() => rate.mutate(score)}>
              <Star className={score <= (item.my_rating ?? 0) ? 'fill-primary text-primary' : ''} />
            </Button>
          ))}
          {item.my_rating != null && <Button variant="ghost" onClick={() => rate.mutate(null)}>{t('feed.remove')}</Button>}
        </fieldset>
      )}
      {rate.isError && <FormError error={errorText(rate.error)} />}
    </section>
  )
}
