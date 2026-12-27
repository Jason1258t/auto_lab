import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TaskList, useTasks } from '@/entities/task'
import { workspaceRights, type Workspace } from '@/entities/workspace'
import { AddResourceButton } from '@/features/workspace-resources'
import { CreateTaskButton } from '@/features/task-form'
import { errorText } from '@/shared/api'
import { EmptyState, FormError, LoadMore, NativeSelect, NoMatches, SearchBox } from '@/shared/ui'

export function WorkspaceTasks({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const tasks = useTasks(workspace.id)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const visible = tasks.data?.filter(
    (task) =>
      (!status || task.status === status) &&
      [task.title, task.pipeline_name].some((text) => text.toLowerCase().includes(query.trim().toLowerCase())),
  )
  return (
    <section className="panel grid gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">{t('tasks.title')}</h2>
        {workspaceRights(workspace).editTasks && (
          <CreateTaskButton
            workspace={workspace}
            addResource={(pipelineId, onAdded, version) => (
              <AddResourceButton workspace={workspace} pipelineId={pipelineId} version={version} onAdded={onAdded} />
            )}
          />
        )}
      </div>
      {tasks.isPending && <p>{t('common.loading')}</p>}
      {tasks.isError && <FormError error={errorText(tasks.error)} onRetry={() => void tasks.refetch()} />}
      {tasks.data &&
        (tasks.data.length ? (
          <>
            <div className="flex flex-wrap gap-2">
              <SearchBox ref={search} label={t('tasks.search')} value={query} change={setQuery} />
              <NativeSelect aria-label={t('tasks.status')} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">{t('tasks.all')}</option>
                {['draft', 'queued', 'running', 'in_review', 'done', 'cancelled', 'failed'].map((s) => (
                  <option key={s} value={s}>
                    {t('taskStatus.' + s)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {visible?.length ? <TaskList tasks={visible} /> : (
              <NoMatches
                message={t('tasks.noMatch')}
                search={search}
                reset={() => {
                  setQuery('')
                  setStatus('')
                }}
              />
            )}
          </>
        ) : (
          <EmptyState illustration="checklist">{t('tasks.empty')}</EmptyState>
        ))}
      <LoadMore filters list={tasks} />
    </section>
  )
}
