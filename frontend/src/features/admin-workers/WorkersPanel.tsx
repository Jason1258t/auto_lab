import { ChevronRight, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Link, useSearchParams } from 'react-router'

import { pageSize, useOperations, type Operations } from '@/entities/admin'
import { ApiError, errorText } from '@/shared/api'
import { formatDuration } from '@/shared/lib/format'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormError, Input, Label } from '@/shared/ui'
import { Load, Telemetry, Workers } from './Resources'

function Decision({ task, gateway }: {
  task: Operations['tasks'][number]
  gateway?: Operations['gateways'][number]
}) {
  const { t, i18n } = useTranslation()
  const p = task.placement
  const queued = task.state === 'queued'
  const showRetry = task.waiting_for_quota || (queued && ['rpm', 'rate_limited', 'concurrency'].includes(p?.blocker ?? ''))
  const rejections = p?.blocker === 'no_match' ? [...new Set(p.candidates.map(c => c.reason))] : []
  return (
    <details className="group py-3">
      <summary className="flex cursor-pointer items-start gap-2 rounded-md focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight className="mt-0.5 size-4 shrink-0 group-open:rotate-90" aria-hidden />
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <strong>{t('ops.task', { id: task.task_id })}</strong>
            <Badge variant={queued ? 'secondary' : 'outline'}>{t('ops.state.' + task.state)}</Badge>
            {task.worker_id && <strong className="break-all text-primary">{task.worker_id}</strong>}
            {task.waiting_for_quota && <span className="font-medium">{t('ops.quota')}</span>}
          </span>
          {queued && p?.blocker && (
            <span>
              {t('ops.blocker.' + p.blocker)}
              {rejections.map(reason => <span key={reason}> · {t('ops.reason.' + reason)}</span>)}
            </span>
          )}
          {queued && p?.blocker === 'concurrency' && gateway?.concurrent && (
            <span>{t('ops.slots', { active: gateway.occupied, max: gateway.concurrent })}</span>
          )}
          {showRetry && gateway && gateway.retry_seconds > 0 && (
            <span>{t('ops.retry', { time: formatDuration(gateway.retry_seconds) })}</span>
          )}
          {queued && task.delivery && (!p?.blocker || task.delivery !== 'pending') && <span>{t('ops.delivery.' + task.delivery)}</span>}
          {!queued && p?.criterion && <span>{t('ops.criterion.' + p.criterion)}</span>}
          <span className="text-muted-foreground">
            {t('ops.route', { pool: task.pool, provider: task.provider_id, model: task.model_id })}
          </span>
        </span>
      </summary>
      {p && (
        <div className="mt-3 grid gap-2 rounded-lg bg-muted p-3 sm:ml-6">
          {task.assigned_at && <span>{t('ops.assigned', { time: new Date(task.assigned_at).toLocaleString(i18n.language) })}</span>}
          <strong>{t(p.worker_side ? 'ops.local' : 'ops.backend')}</strong>
          <span>{t('ops.needs', { ram: p.min_ram_mb, vram: p.min_vram_mb })}</span>
          {p.candidates.map(c => (
            <div className="grid gap-1 border-t border-border pt-2" key={c.worker_id}>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="break-all">{c.worker_id}</strong>
                {task.worker_id === c.worker_id ? <Badge>{t('ops.selected')}</Badge> : t('ops.reason.' + c.reason)}
              </div>
              <Telemetry stats={c} />
            </div>
          ))}
        </div>
      )}
    </details>
  )
}

export function WorkersPanel() {
  const { t, i18n } = useTranslation()
  const [offset, setOffset] = useState(0)
  const [recent, setRecent] = useState(false)
  const [params, setParams] = useSearchParams()
  const number = Number(params.get('task'))
  const taskId = Number.isSafeInteger(number) && number > 0 ? number : undefined
  const [input, setInput] = useState(taskId ? String(taskId) : '')
  function setTaskId(id?: number) {
    setParams({ tab: 'workers', ...(id ? { task: String(id) } : {}) }, { replace: true })
  }
  const query = useOperations(recent, offset, taskId)
  const denied = query.error instanceof ApiError && [401, 403].includes(query.error.status)
  const data = denied ? undefined : query.data
  const stale = query.isError || query.isPaused

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{t('ops.title')}</h2>
          {data && <p className="text-muted-foreground">{t('ops.updated', { time: new Date(data.sampled_at).toLocaleTimeString(i18n.language) })}</p>}
        </div>
        <Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
          <RefreshCw /> {t('ops.refresh')}
        </Button>
      </div>
      {(query.isLoading || (!data && query.isPaused)) && <p role="status">{t('ops.loading')}</p>}
      {query.isError && <FormError error={errorText(query.error)} />}
      {stale && data && <p role="alert" className="text-destructive">{t('ops.stale')}</p>}
      {data && <>
        {taskId && <Link className="text-link w-fit" to={'/tasks/' + taskId}>{t('ops.back', { id: taskId })}</Link>}
        <Workers workers={data.workers} stale={stale} />
        <Card>
          <CardHeader>
            <CardTitle>{t('ops.decisions')}</CardTitle>
            <CardDescription>{t(recent ? 'ops.history' : 'ops.help')}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-end justify-between gap-3 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                {[false, true].map(history => (
                  <Button key={String(history)} size="sm" variant={history === recent ? 'default' : 'outline'}
                    aria-pressed={recent === history} onClick={() => { setRecent(history); setOffset(0) }}>
                    {t(history ? 'ops.recent' : 'ops.active')}
                  </Button>
                ))}
              </div>
              <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
                event.preventDefault()
                setTaskId(input ? Number(input) : undefined)
                setOffset(0)
              }}>
                <div className="grid gap-1.5">
                  <Label htmlFor="ops-id">{t('ops.id')}</Label>
                  <Input id="ops-id" type="number" min={1} max={Number.MAX_SAFE_INTEGER} value={input}
                    onChange={event => setInput(event.target.value)} className="h-8 w-32" />
                </div>
                <Button type="submit" size="sm" variant="outline">{t('ops.find')}</Button>
                {taskId && <Button size="sm" type="button" variant="ghost" onClick={() => {
                  setInput(''); setTaskId(undefined); setOffset(0)
                }}>{t('ops.clear')}</Button>}
              </form>
            </div>
            {query.isPlaceholderData ? <p role="status">{t('ops.loading')}</p> : <>
              {!data.tasks.length && <p className="py-3 text-muted-foreground">{t('ops.empty')}</p>}
              <div className="divide-y divide-border">
                {data.tasks.map(task => (
                  <Decision key={task.task_id + '/' + task.assigned_at} task={task}
                    gateway={data.gateways.find(g => g.provider_id === task.provider_id)} />
                ))}
              </div>
              {(offset > 0 || data.total > pageSize) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                  <Button variant="outline" size="sm" disabled={!offset} onClick={() => setOffset(offset - pageSize)}>{t('ops.previous')}</Button>
                  {!!data.tasks.length && t('ops.range', { first: offset + 1, last: offset + data.tasks.length, total: data.total })}
                  <Button variant="outline" size="sm" disabled={offset + pageSize >= data.total} onClick={() => setOffset(offset + pageSize)}>{t('ops.next')}</Button>
                </div>
              )}
            </>}
          </CardContent>
        </Card>
        <Load pools={data.pools} gateways={data.gateways} />
      </>}
    </div>
  )
}
