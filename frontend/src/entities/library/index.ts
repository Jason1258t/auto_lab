import { useInfiniteQuery, useQuery } from '@tanstack/react-query'

import { api, call, type components } from '@/shared/api'

export type LibraryFilters = { q?: string; kind?: LibraryEntry['kind']; author: string; starred: boolean; sort: 'recent' | 'stars' }
export type LibraryEntry = components['schemas']['ItemOut'] | components['schemas']['ReleaseOut']

const defaults: LibraryFilters = { author: '', starred: false, sort: 'recent' }

export function useLibrary(userId: number | undefined, community: boolean, filters = defaults) {
  return useInfiniteQuery({
    queryKey: ['library', userId, community, filters],
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam: before }): Promise<LibraryEntry[]> =>
      community
        ? call(api.GET('/api/v1/community', { params: { query: { ...filters, before } } }))
        : call(api.GET('/api/v1/library', { params: { query: { before, q: filters.q, kind: filters.kind } } })),
    getNextPageParam: (last) => (last.length === 30 ? last.at(-1)?.id : undefined),
  })
}

export function useRelease(userId: number | undefined, id: number) {
  return useQuery({
    queryKey: ['library', userId, 'release', id],
    enabled: Number.isSafeInteger(id) && id > 0,
    retry: false,
    staleTime: 0,
    queryFn: () => call(api.GET('/api/v1/community/{release_id}', { params: { path: { release_id: id } } })),
  })
}

export function installationKind(kind: LibraryEntry['kind']) {
  return kind === 'agent' ? 'skill' : kind
}

export function workspaceCopyName(item: LibraryEntry, inputName: string) {
  const suffix = ' v' + item.version
  return (inputName || Array.from(item.name).slice(0, 100 - suffix.length).join('')) + suffix
}

export { default as catalog } from './catalog.json'
export { sources } from './sources'
export { CatalogOrigin } from './Origin'
