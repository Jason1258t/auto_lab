import { useQuery } from '@tanstack/react-query'

import { api, call, type components } from '@/shared/api'
import { usePagedList } from '@/shared/lib/usePagedList'

export type Publication = components['schemas']['PublicationOut']
export type PublicationDetail = components['schemas']['PublicationDetail']
export type Publisher = components['schemas']['PublisherOut']

export const publicationKeys = {
  feed: (publisherId: number | null) => ['publications', 'feed', publisherId] as const,
  one: (id: number) => ['publications', id] as const,
  publisher: (id: number) => ['publishers', id] as const,
  myPublishers: ['publishers', 'mine'] as const,
}

/** The public feed, newest first; one publisher's only if given. */
export function usePublications(publisherId: number | null = null, q = '', evidence = false, sort: 'rating' | 'recent' = 'recent') {
  return usePagedList<Publication>([...publicationKeys.feed(publisherId), q, evidence, sort], (page) =>
    call(api.GET('/api/v1/publications', {
      params: { query: { ...page, q, evidence, sort, publisher_id: publisherId ?? undefined } },
    })),
  )
}

export function usePublication(id: number, userId?: number) {
  return useQuery({
    queryKey: [...publicationKeys.one(id), userId],
    queryFn: () =>
      call(api.GET('/api/v1/publications/{publication_id}', { params: { path: { publication_id: id } } })),
  })
}

export function usePublisher(id: number) {
  return useQuery({
    queryKey: publicationKeys.publisher(id),
    queryFn: () => call(api.GET('/api/v1/publishers/{publisher_id}', { params: { path: { publisher_id: id } } })),
  })
}

export function useMyPublishers(enabled = true) {
  return useQuery({
    queryKey: publicationKeys.myPublishers,
    queryFn: () => call(api.GET('/api/v1/publishers/mine')),
    enabled,
  })
}
