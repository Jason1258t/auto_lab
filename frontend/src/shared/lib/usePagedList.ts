import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query'

/** One cache for all loaded pages. Keep the existing keys so mutations
 * invalidate the whole list. Search and filters run on the loaded rows. */
export function usePagedList<T>(
  queryKey: QueryKey,
  load: (page: { offset: number; limit: number }) => Promise<T[]>,
  poll?: (rows: T[]) => number | false,
) {
  const limit = 50
  return useInfiniteQuery({
    queryKey,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => load({ offset: pageParam, limit }),
    getNextPageParam: (last, _, offset) => last.length === limit ? offset + limit : undefined,
    select: (data) => data.pages.flat(),
    refetchInterval: (query) => poll?.(query.state.data?.pages.flat() ?? []) ?? false,
  })
}
