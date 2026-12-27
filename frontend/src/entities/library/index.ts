import { useInfiniteQuery } from '@tanstack/react-query'

import { api, call, type components } from '@/shared/api'

export type LibraryFilters = { author: string; starred: boolean; sort: 'recent' | 'stars' }
export type LibraryEntry = components['schemas']['ItemOut'] | components['schemas']['ReleaseOut']

const defaults: LibraryFilters = { author: '', starred: false, sort: 'recent' }

export function useLibrary(userId: number | undefined, community: boolean, filters = defaults) {
  return useInfiniteQuery({
    queryKey: ['library', userId, community, filters],
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam: before }): Promise<LibraryEntry[]> =>
      community
        ? call(api.GET('/api/v1/community', { params: { query: { ...filters, before } } }))
        : call(api.GET('/api/v1/library', { params: { query: { before } } })),
    getNextPageParam: (last) => (last.length === 30 ? last.at(-1)?.id : undefined),
  })
}

export function workspaceCopyName(item: LibraryEntry, inputName: string) {
  const suffix = ' v' + item.version
  return (inputName || Array.from(item.name).slice(0, 100 - suffix.length).join('')) + suffix
}

export { default as catalog } from './catalog.json'
export { sources } from './sources'
export { CatalogOrigin } from './Origin'
