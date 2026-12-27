import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pause, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Operations } from '@/entities/admin'
import { api, call, errorText, type components } from '@/shared/api'
import { formatDuration } from '@/shared/lib/format'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormError } from '@/shared/ui'

type Worker = Operations['workers'][number]

export function Telemetry({ stats }: { stats: components['schemas']['Stats'] }) {
  const { t } = useTranslation()
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
      <span>{t('ops.cpu', { n: stats.cpu_percent })}</span>
      <span>{t('ops.ram', { n: stats.ram_mb })}</span>
      <span>{stats.vram_mb === null ? t('ops.noVram') : t('ops.vram', { n: stats.vram_mb })}</span>
    </span>
  )
}

export function Workers({ workers, stale }: { workers: Worker[]; stale: boolean }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const change = useMutation({
    mutationFn: ({ pool, worker_id, paused }: Worker) =>
      call(api.PUT('/api/v1/admin/workers/{pool}/{worker_id}', {
        params: { path: { pool, worker_id } }, body: { paused: !paused },
      })),
    onSettled: () => client.invalidateQueries({ queryKey: ['admin', 'operations'] }),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-3">
          {t('ops.workers')}
          <Badge variant="secondary">{t('ops.online', { live: workers.filter(w => w.live).length, total: workers.length })}</Badge>
        </CardTitle>
        <CardDescription>{t('ops.pauseHint')}</CardDescription>
      </CardHeader>
      <CardContent>
        {change.isError && <FormError error={errorText(change.error)} />}
        {!workers.length && <p className="text-muted-foreground">{t('ops.noWorkers')}</p>}
        <ul className="divide-y divide-border">
          {workers.map(w => (
            <li key={w.pool + '/' + w.worker_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="grid min-w-0 gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="break-all">{w.worker_id}</strong>
                  <span className="text-muted-foreground">{w.pool}</span>
                  {!w.live && <Badge variant="destructive">{t('ops.offline')}</Badge>}
                  {w.paused ? (
                    <Badge variant="secondary">{t(w.live && w.task_id ? 'ops.draining' : 'ops.paused')}</Badge>
                  ) : w.live && <Badge variant={w.task_id ? 'default' : 'outline'}>{t(w.task_id ? 'ops.busy' : 'ops.idle')}</Badge>}
                  {w.task_id && <span>{t('ops.task', { id: w.task_id })}</span>}
                </div>
                {w.live && w.stats && <Telemetry stats={w.stats} />}
                <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                  {w.age_seconds !== null && <span>{t('ops.heartbeat', { age: formatDuration(w.age_seconds) })}</span>}
                  {!!w.provider_ids.length && <span>{t('ops.endpoints', { ids: w.provider_ids.join(', ') })}</span>}
                </div>
              </div>
              <Button size="sm" variant="outline" disabled={stale || change.isPending}
                aria-label={t(w.paused ? 'ops.resumeLabel' : 'ops.pauseLabel', { id: w.worker_id })}
                onClick={() => change.mutate(w)}>
                {w.paused ? <Play /> : <Pause />}
                {t(w.paused ? 'ops.resume' : 'ops.pause')}
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function Slots({ active, max }: { active: number; max: number | null }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {t(max === null ? 'ops.uncapped' : 'ops.slots', { active, max })}
        {max !== null && active >= max && <Badge variant="secondary">{t('ops.full')}</Badge>}
      </div>
      {max !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full bg-primary" style={{ width: Math.min(100, active / max * 100) + '%' }} />
        </div>
      )}
    </div>
  )
}

export function Load({ pools, gateways }: Pick<Operations, 'pools' | 'gateways'>) {
  const { t } = useTranslation()
  return (
    <div className="grid items-start gap-4 tabular-nums lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t('ops.pools')}</CardTitle>
          <CardDescription>{t('ops.poolHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border">
            {pools.map(p => (
              <li key={p.pool} className="grid gap-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{p.pool}</strong>
                  <Badge variant="secondary">{t('ops.queued', { n: p.queued })}</Badge>
                  {t('ops.running', { n: p.running })}
                </div>
                <Slots active={p.occupied} max={p.capacity} />
                {p.pending === null ? <span className="text-destructive">{t('ops.noConsumer')}</span> :
                  <span className="text-muted-foreground">{t('ops.broker', { pending: p.pending, unacked: p.unacknowledged, retries: p.redelivered })}</span>}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('ops.gateways')}</CardTitle>
          <CardDescription>{t('ops.gatewayHint')}</CardDescription>
        </CardHeader>
        <CardContent>
          {!gateways.length && <p className="text-muted-foreground">{t('ops.noGateways')}</p>}
          <ul className="divide-y divide-border">
            {gateways.map(g => (
              <li key={g.provider_id} className="grid gap-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="break-all">{g.name} #{g.provider_id}</strong>
                  <Badge variant="secondary">{t('ops.queued', { n: g.queued })}</Badge>
                </div>
                <Slots active={g.occupied} max={g.concurrent} />
                <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  {t(g.rpm === null ? 'ops.noRpm' : 'ops.requests', { n: g.requests, rpm: g.rpm })}
                  {g.retry_seconds > 0 && <>
                    <Badge variant="destructive">{t(g.rate_limited ? 'ops.limited' : 'ops.rpm')}</Badge>
                    {t('ops.retry', { time: formatDuration(g.retry_seconds) })}
                  </>}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
