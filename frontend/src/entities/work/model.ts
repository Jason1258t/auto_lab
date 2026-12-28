import { useQuery } from '@tanstack/react-query'

import { api, ApiError, call, type components } from '@/shared/api'
import { usePagedList } from '@/shared/lib/usePagedList'

export type Work = components['schemas']['WorkOut']
export type WorkListItem = components['schemas']['WorkListItem']
export type Source = components['schemas']['SourceOut']

export const workKeys = {
  one: (taskId: number) => ['tasks', taskId, 'work'] as const,
  list: (workspaceId: number) => ['workspaces', 'works', workspaceId] as const,
}

/** The work of a task, or null while there is none yet (404). */
export function useWork(taskId: number, enabled = true, revision?: number) {
  return useQuery({
    queryKey: [...workKeys.one(taskId), revision],
    staleTime: revision === undefined ? 0 : 10_000,
    queryFn: async () => {
      try {
        return await call(api.GET('/api/v1/tasks/{task_id}/work', { params: { path: { task_id: taskId }, query: { revision } } }))
      } catch (error) {
        if (error instanceof ApiError && error.status === 404 && revision === undefined) return null
        throw error
      }
    },
    enabled,
  })
}

export function useWorks(workspaceId: number, q = '') {
  return usePagedList<WorkListItem>([...workKeys.list(workspaceId), q], (query) =>
    call(api.GET('/api/v1/workspaces/{workspace_id}/works', {
      params: { path: { workspace_id: workspaceId }, query: { ...query, q } },
    })),
  )
}

/** How many sentences the write step marked "no source". */
export function unsourcedCount(text: string): number {
  return text.split('⚠ no source').length - 1
}
