import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Operations } from '@/entities/admin'
import { renderApp } from '@/test/render'
import { API, apiError, ME, server, TOKENS } from '@/test/server'

const stats = { cpu_percent: 66, ram_mb: 2080, vram_mb: null }
const sample: Operations = {
  sampled_at: '2026-12-26T12:00:00Z',
  workers: [{
    pool: 'default', worker_id: 'node', live: true, paused: false, age_seconds: 1.5,
    stats, task_id: 7, provider_ids: [],
  }],
  pools: [{
    pool: 'default', capacity: 2, occupied: 1, queued: 1, running: 1,
    pending: 1, unacknowledged: 1, redelivered: 0,
  }],
  gateways: [{
    provider_id: 3, name: 'Sybil', occupied: 1, concurrent: 2, requests: 4, rpm: 10,
    queued: 1, retry_seconds: 22, rate_limited: true,
  }],
  tasks: [{
    task_id: 8, provider_id: 3, model_id: 6, pool: 'default', state: 'queued',
    delivery: 'pending', waiting_for_quota: false,
    placement: {
      worker_side: false, min_ram_mb: 1, min_vram_mb: 0, criterion: null, blocker: 'rate_limited',
      candidates: [{ worker_id: 'node', reason: 'busy', ...stats }],
    },
  }],
  total: 1,
}

const asAdmin = [
  http.post(API + '/auth/refresh', () => HttpResponse.json(TOKENS)),
  http.get(API + '/me', () => HttpResponse.json({ ...ME, is_admin: true })),
]
const url = API + '/admin/operations'

test('shows queue and gateway limits, drains and resumes a worker, disables stale controls', async () => {
  const user = userEvent.setup()
  let paused = false
  let offline = false
  const actions: unknown[] = []
  server.use(
    ...asAdmin,
    http.get(url, () => offline ? apiError(503, 'control_unavailable', 'Unavailable') : HttpResponse.json({
      ...sample, workers: [{ ...sample.workers[0], paused }],
    })),
    http.put(API + '/admin/workers/default/node', async ({ request }) => {
      const body = await request.json() as { paused: boolean }
      actions.push(body)
      paused = body.paused
      return HttpResponse.json(body)
    }),
  )
  renderApp('/admin?tab=workers')
  const worker = within((await screen.findByRole('button', { name: 'Pause node' })).closest('li')!)
  expect(worker.getByText('CPU 66%')).toBeVisible()
  expect(worker.getByText('VRAM unreported')).toBeVisible()
  expect(screen.getByText(/1 unacknowledged/)).toBeVisible()
  expect(screen.getByText(/4 \/ 10 requests/)).toBeVisible()
  expect(screen.getByText('HTTP 429')).toBeVisible()
  expect(screen.getAllByText(/Retry in 22 s/)).toHaveLength(2)
  await user.click(screen.getByText(/cooling down after HTTP 429/))
  expect(screen.getByText('Already running a task')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Pause node' }))
  expect(await screen.findByText('Finishing task')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Resume node' }))
  const pause = await screen.findByRole('button', { name: 'Pause node' })
  expect(actions).toEqual([{ paused: true }, { paused: false }])
  await waitFor(() => expect(pause).toBeEnabled())
  offline = true
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText(/Updates stopped/)).toBeVisible()
  expect(pause).toBeDisabled()
})

test('filters recent assignments by task ID and shows the original comparison', async () => {
  const user = userEvent.setup()
  server.use(
    ...asAdmin,
    http.get(url, ({ request }) => {
      const params = new URL(request.url).searchParams
      if (params.get('recent') !== 'true') return HttpResponse.json(sample)
      if (params.get('task_id') !== '7') return HttpResponse.json({ ...sample, tasks: [], total: 0 })
      return HttpResponse.json({
        ...sample, tasks: [{
          ...sample.tasks[0], state: 'recent', task_id: 7, worker_id: 'node', delivery: null,
          assigned_at: sample.sampled_at,
          placement: {
            ...sample.tasks[0].placement, blocker: null, criterion: 'cpu',
            candidates: [
              { worker_id: 'node', reason: 'eligible', ...stats, cpu_percent: 10 },
              { worker_id: 'other', reason: 'eligible', ...stats, cpu_percent: 20 },
            ],
          },
        }],
      })
    }),
  )
  renderApp('/admin?tab=workers')
  await user.click(await screen.findByRole('button', { name: 'Recent assignments' }))
  expect(await screen.findByText(/No matching tasks/)).toBeVisible()
  await user.type(screen.getByLabelText('Task ID'), '7')
  await user.click(screen.getByRole('button', { name: 'Find' }))
  await user.click(await screen.findByText(/Lower CPU use/))
  expect(screen.getByText('Selected')).toBeVisible()
  for (const n of [10, 20, 66]) expect(screen.getByText('CPU ' + n + '%')).toBeVisible()
})
