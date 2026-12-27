// New task and the task page, through the whole app with a fake backend.
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { CallLog, LlmCall } from '@/entities/call'
import type { Review } from '@/entities/review'
import type { TaskDetail } from '@/entities/task'
import type { Workspace } from '@/entities/workspace'
import { API, apiError, server, signedIn } from '@/test/server'
import { renderApp } from '@/test/render'

const OWNED: Workspace = {
  id: 7,
  name: 'Sky research',
  description: null,
  visibility: 'private',
  owner_id: 1,
  owner_username: 'ann',
  owner_display_name: 'Ann',
  archived_at: null,
  created_at: '2026-10-07T10:00:00Z',
  is_owner: true,
  my_roles: [],
}
const PLAN = [
  { step_id: 'plan', kind: 'plan' },
  { step_id: 'search', kind: 'web_search' },
  { step_id: 'write', kind: 'write' },
]
const DRAFT: TaskDetail = {
  allowed_actions: ['edit', 'queue', 'delete', 'assign'], blocked_actions: {}, work_revision: null, publication_id: null,
  id: 11,
  workspace_id: 7,
  title: 'Why is the sky blue?',
  input: 'Explain Rayleigh scattering.',
  status: 'draft',
  pipeline_name: 'research',
  pipeline_version: '1.0.0',
  pipeline_version_id: 1,
  provider_id: 1,
  model_id: 1,
  created_by: 1,
  reviewer_id: 1,
  created_at: '2026-10-07T10:00:00Z',
  started_at: null,
  finished_at: null,
  plan: PLAN,
  steps: [],
}
const step = (index: number, id: string, status: 'pending' | 'running' | 'done', review_id: number | null = null) => ({
  step_index: index,
  step_id: id,
  kind: id,
  status,
  summary: status === 'done' ? `${id} finished` : null,
  review_id,
  started_at: status === 'pending' ? null : '2026-10-07T10:00:00Z',
  finished_at: status === 'done' ? '2026-10-07T10:00:04Z' : null,
})

const BOB = { user_id: 2, username: 'bob', display_name: 'Bob', roles: ['member'] }

function taskAnswers(
  task: () => TaskDetail,
  workspace: Workspace = OWNED,
  calls: LlmCall[] = [],
  reviews: () => Review[] = () => [],
) {
  return [
    ...signedIn,
    http.get(`${API}/tasks/11`, () => HttpResponse.json(task())),
    http.get(`${API}/tasks/11/calls`, () => HttpResponse.json(calls)),
    http.get(`${API}/tasks/11/reviews`, () => HttpResponse.json(reviews())),
    http.get(`${API}/tasks/11/work`, () => HttpResponse.json({
      revision: 1, text: 'Original text', sources: [], summary: null, task_id: 11,
      workspace_id: 7, title: DRAFT.title, task_status: task().status, updated_at: DRAFT.created_at,
    })),
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(workspace)),
    http.get(`${API}/workspaces/7/members`, () => HttpResponse.json([BOB])),
  ]
}

const CALL: LlmCall = {
  id: 31,
  step_index: 0,
  attempt: 1,
  status: 'done',
  error: null,
  created_at: '2026-10-07T10:00:00Z',
  started_at: '2026-10-07T10:00:00Z',
  finished_at: '2026-10-07T10:00:03.500Z',
  input_tokens: 120,
  output_tokens: 30,
  finish_reason: 'stop',
  valid_json: true,
}
const LOG: CallLog = {
  request: {
    model: 'qwen2.5:3b',
    messages: [
      { role: 'system', content: 'You plan web research. Reply with JSON only.' },
      { role: 'user', content: 'Research task: <b>sky</b>' },
    ],
    schema: { type: 'object', required: ['queries'] },
    params: {},
  },
  response: { text: '{"queries":["why sky blue"]}', raw: null },
  created_at: '2026-10-07T10:00:00Z',
  answered_at: '2026-10-07T10:00:03Z',
}

test('a new task is created as a draft and opens its page', async () => {
  let sent: unknown = null
  server.use(
    ...taskAnswers(() => DRAFT),
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/workspaces/7/members`, () =>
      HttpResponse.json([{ user_id: 2, username: 'bob', display_name: 'Bob', roles: ['member'] }]),
    ),
    http.get(`${API}/workspaces/7/pipelines/1/inputs`, () => HttpResponse.json({ format: 1, inputs: [] })),
    http.get(`${API}/pipelines`, () =>
      HttpResponse.json([
        { id: 1, name: 'research', description: null, version_id: 1, version_name: '1.0.0' },
        { id: 2, name: 'study_notes', description: null, version_id: null, version_name: null },
      ]),
    ),
    http.get(`${API}/models`, () =>
      HttpResponse.json([
        { id: 1, provider_id: 1, provider_name: 'Ollama', name: 'qwen2.5:3b', context_length: 4096, vram_mb: null, ram_mb: null, cost_per_1m_input: null, cost_per_1m_output: null, description: null, available: true, created_at: '2026-10-07T10:00:00Z' },
        { id: 2, provider_id: 1, name: 'off-model', context_length: 4096, vram_mb: null, ram_mb: null, cost_per_1m_input: null, cost_per_1m_output: null, description: null, available: false, created_at: '2026-10-07T10:00:00Z' },
      ]),
    ),
    http.post(`${API}/workspaces/7/tasks`, async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json(DRAFT, { status: 201 })
    }),
  )
  renderApp('/workspaces/7')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New task' }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByLabelText('Title'), 'Why is the sky blue?')
  await user.type(within(dialog).getByLabelText('Task'), 'Explain Rayleigh scattering.')
  expect(within(dialog).getByText('research 1.0.0')).toBeVisible()
  // Pipelines without a version and unavailable models are not offered.
  expect(within(dialog).getAllByRole('option').map((o) => o.textContent)).toEqual([
    'Research with sources',
    'Ollama',
    'qwen2.5:3b',
    'Me',
    'Bob',
    'nobody',
  ])
  await user.selectOptions(within(dialog).getByLabelText('Reviewer'), 'Bob')
  await user.click(within(dialog).getByRole('button', { name: 'Save draft' }))

  expect(await screen.findByText('This is a draft. Nothing runs until you queue it.')).toBeInTheDocument()
  expect(sent).toEqual({
    title: 'Why is the sky blue?',
    input: 'Explain Rayleigh scattering.',
    pipeline_id: 1,
    pipeline_version_id: 1,
    provider_id: 1,
    model_id: 1,
    reviewer_id: 2,
  })
})

test('a draft shows the planned steps and can be queued', async () => {
  let current = DRAFT
  server.use(
    ...taskAnswers(() => current),
    http.post(`${API}/tasks/11/queue`, () => {
      current = { ...DRAFT, status: 'queued', allowed_actions: ['cancel', 'delete'] }
      return HttpResponse.json(current)
    }),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  expect(await screen.findByText('web_search')).toBeInTheDocument()
  expect(screen.getAllByLabelText('Waiting')).toHaveLength(3)
  await user.click(await screen.findByRole('button', { name: 'Queue' }))
  expect(await screen.findByText('Queued')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Waiting for a worker')
  expect(screen.queryByRole('link', { name: 'Step details' })).not.toBeInTheDocument()
  expect(screen.getByText('Updating…')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
})

test('a running task shows each step, and a revision after a review', async () => {
  const running: TaskDetail = {
    ...DRAFT,
    status: 'running',
    steps: [step(0, 'plan', 'done'), step(1, 'search', 'done'), step(2, 'write', 'done'), step(3, 'write', 'running', 5)],
  }
  server.use(...taskAnswers(() => running, OWNED, [
    { ...CALL, step_index: 3, attempt: 4, status: 'failed' },
    { ...CALL, id: 32, step_index: 3, attempt: 2, status: 'running', finished_at: null },
    { ...CALL, id: 33, step_index: 2, attempt: 3 },
  ]))
  renderApp('/tasks/11')
  await screen.findByRole('button', { name: /Model call 32/ })
  expect(screen.getByRole('status')).toHaveTextContent('Running step 4 · write · Model attempt 2')
  const link = screen.getByRole('link', { name: 'Step details' })
  expect(link).toHaveAttribute('href', '#task-step-3')
  expect(document.getElementById('task-step-3')).toContainElement(screen.getByLabelText('Running'))
  expect(await screen.findByText('search finished')).toBeInTheDocument()
  expect(screen.getByRole('progressbar', { name: '3 of 4 steps complete' })).toHaveValue(3)
  expect(screen.getAllByText('4 s')).toHaveLength(3)
  expect(screen.getByText('Revision after a rejected review')).toBeInTheDocument()
  expect(screen.getByLabelText('Running')).toBeInTheDocument()
})

test('a failed task links to the interrupted step even after the worker resets it', async () => {
  const interrupted = { ...step(1, 'search', 'pending'), summary: 'Failed: search timed out' }
  server.use(...taskAnswers(() => ({
    ...DRAFT, status: 'failed', steps: [step(0, 'plan', 'done'), interrupted, step(2, 'write', 'pending')],
  })))
  renderApp('/tasks/11')
  expect(await screen.findByRole('alert')).toHaveTextContent('Task failed at step 2 · search')
  expect(screen.getByRole('link', { name: 'Step details' })).toHaveAttribute('href', '#task-step-1')
  expect(document.getElementById('task-step-1')).toHaveTextContent('Failed: search timed out')
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('cancellation overrides a stale running step and call', async () => {
  server.use(...taskAnswers(() => ({
    ...DRAFT, status: 'cancelled', steps: [step(0, 'plan', 'running')],
  }), OWNED, [{ ...CALL, status: 'running', finished_at: null }]))
  renderApp('/tasks/11')
  await screen.findByRole('button', { name: /Model call 31/ })
  expect(screen.getByRole('status')).toHaveTextContent('This task was cancelled and cannot be restarted.')
  expect(screen.queryByRole('link', { name: 'Step details' })).not.toBeInTheDocument()
})

test('a member sees the task but no buttons', async () => {
  const member: Workspace = { ...OWNED, owner_id: 9, is_owner: false, my_roles: ['member'] }
  server.use(...taskAnswers(() => DRAFT, member))
  renderApp('/tasks/11')
  expect(await screen.findByRole('heading', { name: 'Why is the sky blue?' })).toBeInTheDocument()
  expect(await screen.findByText('← Sky research')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Queue' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
})

test('delete asks first and goes back to the workspace', async () => {
  server.use(
    ...taskAnswers(() => DRAFT),
    http.delete(`${API}/tasks/11`, () => new HttpResponse(null, { status: 204 })),
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
  expect(await screen.findByText('No tasks yet.')).toBeInTheDocument()
})

test('an unknown task shows a clear message', async () => {
  server.use(...signedIn, http.get(`${API}/tasks/404`, () => apiError(404, 'task_not_found', 'Task 404 not found')))
  renderApp('/tasks/404')
  expect(await screen.findByText('This task does not exist, or you have no access to it.')).toBeInTheDocument()
})

test('each step lists its model calls; a call opens its full prompt and answer', async () => {
  const done: TaskDetail = { ...DRAFT, status: 'in_review', work_revision: 1, allowed_actions: ['accept', 'reject', 'assign'], steps: [step(0, 'plan', 'done'), step(1, 'search', 'done'), step(2, 'write', 'done')] }
  const failed: LlmCall = { ...CALL, id: 32, step_index: 2, attempt: 2, status: 'failed', error: 'The model did not answer', input_tokens: null, output_tokens: null, valid_json: null, finish_reason: null }
  let logRequests = 0
  server.use(
    ...taskAnswers(() => done, OWNED, [CALL, failed]),
    http.get(`${API}/calls/31/log`, () => {
      logRequests += 1
      return HttpResponse.json(LOG)
    }),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  const call = await screen.findByRole('button', { name: /Model call 31/ })
  expect(call).toHaveTextContent('120 → 30 tokens · 3.5 s')
  expect(screen.getByText('The model did not answer')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Model call 32/ })).toHaveTextContent('attempt 2')
  expect(logRequests).toBe(0) // the log loads only when opened

  await user.click(call)
  expect(await screen.findByText('You plan web research. Reply with JSON only.')).toBeInTheDocument()
  // Web text is shown as text, never as HTML.
  expect(screen.getByText('Research task: <b>sky</b>')).toBeInTheDocument()
  expect(screen.getByText(/"why sky blue"/)).toBeInTheDocument()
  expect(screen.getByText('Expected JSON shape')).toBeInTheDocument()

  await user.click(call) // close and open again: no second request
  await user.click(call)
  expect(logRequests).toBe(1)
})

test('a deleted log shows a clear message', async () => {
  const done: TaskDetail = { ...DRAFT, status: 'done', steps: [step(0, 'plan', 'done')] }
  server.use(
    ...taskAnswers(() => done, OWNED, [CALL]),
    http.get(`${API}/calls/31/log`, () => apiError(404, 'log_not_found', 'No log for call 31')),
  )
  renderApp('/tasks/11')
  await userEvent.setup().click(await screen.findByRole('button', { name: /Model call 31/ }))
  expect(await screen.findByText('The full log of this call is not kept any more.')).toBeInTheDocument()
})

test('the reviewer rejects with a comment; the task runs again and the review is listed', async () => {
  let current: TaskDetail = { ...DRAFT, status: 'in_review', work_revision: 1, allowed_actions: ['accept', 'reject', 'assign'], steps: [step(0, 'plan', 'done'), step(1, 'search', 'done'), step(2, 'write', 'done')] }
  let reviews: Review[] = []
  let sent: unknown = null
  server.use(
    ...taskAnswers(() => current, OWNED, [], () => reviews),
    http.post(`${API}/tasks/11/reviews`, async ({ request }) => {
      sent = await request.json()
      current = { ...current, status: 'queued', allowed_actions: ['cancel', 'delete'] }
      reviews = [{ id: 5, revision: 1, task_id: 11, reviewer_id: 1, result: 'rejected', comment: 'Add a source for sentence 2.', created_at: '2026-10-07T11:00:00Z' }]
      return HttpResponse.json(reviews[0], { status: 201 })
    }),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  const reject = await screen.findByRole('button', { name: 'Reject and run again' })
  expect(reject).toBeDisabled() // a rejection needs a comment
  await user.type(screen.getByLabelText('Comment'), 'Add a source for sentence 2.')
  await user.click(reject)

  expect(await screen.findByText('Queued')).toBeInTheDocument()
  expect(await screen.findByText('Add a source for sentence 2.', { selector: 'p' })).toBeInTheDocument()
  expect(screen.getByText('Rejected')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  expect(sent).toEqual({ revision: 1, result: 'rejected', comment: 'Add a source for sentence 2.' })
})

test('a member who is not the reviewer only sees who reviews', async () => {
  const member: Workspace = { ...OWNED, owner_id: 9, owner_display_name: 'Zoe', is_owner: false, my_roles: ['member'] }
  const inReview: TaskDetail = { ...DRAFT, status: 'in_review', work_revision: 1, allowed_actions: [], blocked_actions: { accept: 'forbidden' }, reviewer_id: 2 }
  server.use(...taskAnswers(() => inReview, member))
  renderApp('/tasks/11')
  expect(await screen.findByText('Waiting for the review by Bob.')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Ready for review')
  expect(screen.getByRole('link', { name: 'Go to review' })).toHaveAttribute('href', '#review')
  expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  expect(screen.getByText('Reviewer: Bob')).toBeInTheDocument()
})

test('the assigned reviewer accepts', async () => {
  const member: Workspace = { ...OWNED, owner_id: 9, owner_display_name: 'Zoe', is_owner: false, my_roles: ['member'] }
  let current: TaskDetail = { ...DRAFT, status: 'in_review', work_revision: 1, allowed_actions: ['accept', 'reject', 'assign'], reviewer_id: 1 } // ME is user 1
  server.use(
    ...taskAnswers(() => current, member),
    http.post(`${API}/tasks/11/reviews`, () => {
      current = { ...current, status: 'done', allowed_actions: [] }
      return HttpResponse.json({ id: 6, task_id: 11, reviewer_id: 1, result: 'accepted', comment: null, created_at: '2026-10-07T11:00:00Z' }, { status: 201 })
    }),
  )
  renderApp('/tasks/11')
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Accept' }))
  expect(await screen.findByText('Done')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Result accepted')
})

test('the owner gives the review to another person', async () => {
  let current: TaskDetail = { ...DRAFT, status: 'in_review' }
  let sent: unknown = null
  server.use(
    ...taskAnswers(() => current),
    http.patch(`${API}/tasks/11`, async ({ request }) => {
      sent = await request.json()
      current = { ...current, reviewer_id: 2 }
      return HttpResponse.json(current)
    }),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  const select = await screen.findByLabelText('Reviewer')
  await screen.findByRole('option', { name: 'Bob' })
  await user.selectOptions(select, 'Bob')
  expect(sent).toEqual({ reviewer_id: 2 })
})

test('task input preview explains steps and prevents duplicate and incompatible selections', async () => {
  server.use(...taskAnswers(() => DRAFT),
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/models`, () => HttpResponse.json([{ id: 1, provider_id: 1, provider_name: 'Ollama', name: 'Local', available: true }])),
    http.get(`${API}/pipelines`, () => HttpResponse.json([{ id: 1, name: 'research', version_id: 3 }])),
    http.get(`${API}/workspaces/7/resources`, () => HttpResponse.json(
      ['style v1', 'style v2', 'other'].map((name, id) => ({ id, name, kind: 'skill', content: 'Keep it brief.' })),
    )),
    http.get(`${API}/workspaces/7/pipelines/1/inputs`, () => HttpResponse.json({
      format: 2, inputs: [{ name: 'style', kind: 'skill', required: true, choices: [0, 1], steps: ['write'], max_chars: 100 }],
    })),
  )
  renderApp('/workspaces/7')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New task' }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Title'), 'Sky')
  await user.type(dialog.getByLabelText('Task'), 'Write')
  await user.click(dialog.getByText(/Workspace resources/))
  expect(await dialog.findByRole('checkbox', { name: /other/ })).toBeDisabled()
  expect(dialog.getByRole('button', { name: 'Save draft' })).toBeDisabled()
  await user.click(dialog.getByRole('checkbox', { name: /style v1/ }))
  expect(dialog.getByRole('checkbox', { name: /style v2/ })).toBeDisabled()
  expect(dialog.getByRole('button', { name: 'Save draft' })).toBeEnabled()
  expect(dialog.getAllByText('Used in write').length).toBeGreaterThan(0)
})

test('a fast rerun cannot show old text or enable review while loading the next revision', async () => {
  let current: TaskDetail = { ...DRAFT, status: 'in_review', work_revision: 1, allowed_actions: ['accept', 'reject'] }
  let release!: () => void
  const loaded = new Promise<void>((resolve) => { release = resolve })
  server.use(
    http.get(`${API}/tasks/11/work`, async ({ request }) => {
      const revision = Number(new URL(request.url).searchParams.get('revision'))
      if (revision === 2) await loaded
      return HttpResponse.json({ revision, text: 'Article ' + revision, sources: [], updated_at: DRAFT.created_at })
    }),
    ...taskAnswers(() => current),
    http.post(`${API}/tasks/11/reviews`, async ({ request }) => {
      expect(await request.json()).toMatchObject({ revision: 1, result: 'rejected' })
      current = { ...current, work_revision: 2 }
      return HttpResponse.json({}, { status: 201 })
    }),
  )
  const user = userEvent.setup()
  renderApp('/tasks/11')
  await screen.findByText('Article 1')
  await user.type(screen.getByLabelText('Comment'), 'Please revise')
  await user.click(screen.getByRole('button', { name: 'Reject and run again' }))
  const history = await screen.findByLabelText('Result history')
  expect(screen.queryByText('Article 1')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  release()
  await screen.findByText('Article 2')
  expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled()
  await user.selectOptions(history, '1')
  await screen.findByText('Article 1')
  expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
})

test('an unavailable file cannot be accepted', async () => {
  server.use(
    http.get(`${API}/tasks/11/work`, () => apiError(409, 'work_unavailable', 'Missing')),
    ...taskAnswers(() => ({ ...DRAFT, status: 'in_review', work_revision: 1, allowed_actions: ['accept'] })),
  )
  renderApp('/tasks/11')
  await screen.findByText(/result file is unavailable/)
  expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
})

test('editing the attachments uses the pinned plan, keeps input after Escape and sends an empty selection', async () => {
  const skill = { id: 8, name: 'style', kind: 'skill' as const, content: 'Use brief sentences.' }
  let sent: unknown
  let preview
  server.use(...taskAnswers(() => ({ ...DRAFT, resources: [skill] })),
    http.get(API + '/pipelines', () => HttpResponse.json([{ id: 1, name: 'research', version_id: 99 }])),
    http.get(API + '/workspaces/7/resources', () => HttpResponse.json([skill])),
    http.get(API + '/models', () => HttpResponse.json([{ id: 1, provider_id: 1, available: true, name: 'Local' }])),
    http.get(API + '/workspaces/7/pipelines/1/inputs', ({ request }) => {
      preview = Object.fromEntries(new URL(request.url).searchParams)
      return HttpResponse.json({ format: 2, inputs: [
        { name: 'style', kind: 'skill', choices: [8], required: false, steps: ['write'] },
      ] })
    }),
    http.patch(API + '/tasks/11', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json(DRAFT)
    }),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  await user.click(await screen.findByRole('button', { name: 'Detach style' }))
  expect(preview).toEqual({ pipeline_version_id: '1', draft_id: '11' })
  await user.type(screen.getByLabelText('Title'), ' Updated')
  await user.keyboard('{Escape}')
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Title')).toHaveValue(DRAFT.title + ' Updated')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(sent).toEqual({ title: DRAFT.title + ' Updated', input: DRAFT.input, resource_ids: [] }))
})
