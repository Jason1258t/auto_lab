import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { LibraryFilters as Filters } from '@/entities/library'
import { api, call, errorText, type components } from '@/shared/api'
import { Button, FormError, FormField, Input } from '@/shared/ui'

import { ResourceKind } from './ResourceKind'

type Release = components['schemas']['ReleaseOut']

export function Search({ filters, change }: { filters: Filters; change: (filters: Filters) => void }) {
  const { t } = useTranslation()
  return (
    <>
      <Input
        type="search"
        className="h-10 min-w-0 basis-60 bg-card sm:flex-1"
        maxLength={100}
        value={filters.author}
        placeholder={t('library.authorSearch')}
        aria-label={t('library.authorSearch')}
        onChange={(e) => change({ ...filters, author: e.target.value })}
      />
      <Button
        variant="outline"
        aria-pressed={filters.starred}
        onClick={() => change({ ...filters, starred: !filters.starred })}
      >
        <Star className={filters.starred ? 'fill-primary text-primary' : ''} />
        {t('library.starred')}
      </Button>
      <select
        className="h-10 rounded-lg border bg-card px-2 text-sm"
        aria-label={t('library.sort')}
        value={filters.sort}
        onChange={(e) => change({ ...filters, sort: e.target.value as Filters['sort'] })}
      >
        <option value="recent">{t('library.recent')}</option>
        <option value="stars">{t('library.mostStars')}</option>
      </select>
    </>
  )
}

export function PackageCard({
  item,
  open,
  onAuthor,
}: {
  item: Release
  open: () => void
  onAuthor: (author: string) => void
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const toggle = useMutation({
    mutationFn: async () => {
      const params = { path: { package_id: item.package_id } }
      if (item.starred) await call(api.DELETE('/api/v1/community/packages/{package_id}/star', { params }))
      else await call(api.PUT('/api/v1/community/packages/{package_id}/star', { params }))
    },
    onSuccess: async () => {
      cache.removeQueries({ queryKey: ['library'], type: 'inactive' })
      await cache.invalidateQueries({ queryKey: ['library'] })
    },
  })
  return (
    <article className="tile flex min-w-0 flex-col gap-4 p-5">
      <button
        onClick={open}
        className="grid flex-1 content-start gap-2 rounded-sm text-left wrap-anywhere hover:text-primary"
      >
        <ResourceKind kind={item.kind} version={item.version} />
        <span className="font-heading text-xl font-semibold">{item.title}</span>
        <span className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
          {item.description ||
            (item.kind === 'skill' || item.kind === 'agent' || item.kind === 'context' ? item.content : t('library.guides.' + item.kind))}
        </span>
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <button
          className="truncate text-sm text-muted-foreground hover:underline"
          title={item.author_display_name}
          onClick={() => onAuthor(item.author)}
        >
          @{item.author}
        </button>
        <Button
          size="sm"
          variant="outline"
          aria-pressed={item.starred}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
        >
          <Star className={item.starred ? 'fill-primary text-primary' : ''} />
          {t(item.starred ? 'library.removeStar' : 'library.giveStar')}{' '}
          <span className="border-l pl-2 tabular-nums">{item.star_count}</span>{' '}
          <span className="sr-only">{item.title}</span>
        </Button>
      </div>
      {toggle.isError && <FormError error={errorText(toggle.error)} />}
    </article>
  )
}

export function PackageEditor({ item, close }: { item: Release; close: () => void }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [title, setTitle] = useState(item.title)
  const [description, setDescription] = useState(item.description)
  const save = useMutation({
    mutationFn: () =>
      call(
        api.PATCH('/api/v1/community/packages/{package_id}', {
          params: { path: { package_id: item.package_id } },
          body: { title, description },
        }),
      ),
    onSuccess: async () => {
      cache.removeQueries({ queryKey: ['library'], type: 'inactive' })
      await cache.invalidateQueries({ queryKey: ['library'] })
      close()
    },
  })
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <FormField
        id="package-title"
        label={t('library.packageTitle')}
        value={title}
        onChange={setTitle}
        maxLength={100}
      />
      <FormField
        id="package-description"
        label={t('library.description')}
        value={description}
        onChange={setDescription}
        maxLength={1000}
        required={false}
        multiline
      />
      <p className="text-sm text-muted-foreground">{t('library.updateHint', { name: item.name })}</p>
      {save.isError && <FormError error={errorText(save.error)} />}
      <Button disabled={!title.trim() || save.isPending} type="submit">
        {t('library.savePackage')}
      </Button>
    </form>
  )
}
