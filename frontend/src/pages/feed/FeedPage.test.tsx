// Publish a work, the public feed, a publication and a publisher page.
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { PublicationDetail } from '@/entities/publication'
import type { TaskDetail } from '@/entities/task'
import type { Work } from '@/entities/work'
import type { Workspace } from '@/entities/workspace'
import { API, server, signedIn } from '@/test/server'
import { renderApp } from '@/test/render'

const PUBLISHER = { id: 4, name: 'Sky Lab', description: 'Notes about the sky.', created_at: '2026-10-07T10:00:00Z' }
const DETAIL: PublicationDetail = {
  method_available: true, rating_count: 0, rating_average: null, my_rating: null, can_rate: false, quote_count: 0,
  id: 3,
  title: 'Why is the sky blue?',
  description: 'A short answer.',
  published_at: '2026-10-07T12:00:00Z',
  publisher: PUBLISHER,
  text: '# Why is the sky blue?\n\nShort waves scatter more [1]. *(⚠ no source)*',
  sources: [],
}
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
const DONE: TaskDetail = {
  allowed_actions: ['publish'], blocked_actions: {}, work_revision: 1, publication_id: null,
  id: 11,
  workspace_id: 7,
  title: 'Why is the sky blue?',
  input: 'Explain it.',
  status: 'done',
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
  plan: [],
  steps: [],
}
const WORK: Work = { revision: 1, task_id: 11, workspace_id: 7, title: DONE.title, task_status: 'done', summary: null, text: DETAIL.text, updated_at: '2026-10-07T11:00:00Z', sources: [] }

function doneTask(workspace: Workspace = OWNED) {
  return [
    ...signedIn,
    http.get(`${API}/tasks/11`, () => HttpResponse.json(workspace.is_owner ? DONE : { ...DONE, allowed_actions: [] })),
    http.get(`${API}/tasks/11/calls`, () => HttpResponse.json([])),
    http.get(`${API}/tasks/11/reviews`, () => HttpResponse.json([])),
    http.get(`${API}/tasks/11/work`, () => HttpResponse.json(WORK)),
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(workspace)),
    http.get(`${API}/workspaces/7/members`, () => HttpResponse.json([])),
  ]
}

test('a first-time owner creates a publisher and publishes in one dialog', async () => {
  const calls: string[] = []
  server.use(
    ...doneTask(),
    http.get(`${API}/publishers/mine`, () => HttpResponse.json([])),
    http.post(`${API}/publishers`, async ({ request }) => {
      calls.push(`publisher ${JSON.stringify(await request.json())}`)
      return HttpResponse.json(PUBLISHER, { status: 201 })
    }),
    http.post(`${API}/publications`, async ({ request }) => {
      calls.push(`publication ${JSON.stringify(await request.json())}`)
      return HttpResponse.json({ ...DETAIL, text: undefined, sources: undefined }, { status: 201 })
    }),
    http.get(`${API}/publications/3`, () => HttpResponse.json(DETAIL)),
  )
  renderApp('/tasks/11')
  const user = userEvent.setup()
  // The button waits for the session, task and workspace permissions.
  await user.click(await screen.findByRole('button', { name: 'Publish' }, { timeout: 3000 }))
  const dialog = await screen.findByRole('dialog')
  expect(dialog.querySelector('[data-topic]')).toHaveAttribute('data-topic', 'telescope')
  const description = within(dialog).getByLabelText('Description')
  const title = within(dialog).getByLabelText('Title')
  await user.clear(title)
  await user.type(description, 'A robot')
  expect(dialog.querySelector('[data-topic]')).toHaveAttribute('data-topic', 'robot')
  await user.clear(description)
  await user.type(title, DONE.title)
  await user.type(await within(dialog).findByLabelText('Publisher name'), 'Sky Lab')
  expect(within(dialog).getByLabelText('Title')).toHaveValue('Why is the sky blue?')
  await user.click(within(dialog).getByRole('button', { name: 'Publish' }))

  expect(await screen.findByText('A short answer.')).toBeInTheDocument()
  expect(document.querySelector('article [data-topic]')).toHaveAttribute('data-topic', 'telescope')
  expect(calls).toEqual([
    'publisher {"name":"Sky Lab"}',
    'publication {"task_id":11,"publisher_id":4,"title":"Why is the sky blue?","description":null}',
  ])
  // A publication keeps the marks, but has no reviewer warning.
  expect(screen.getByText('(⚠ no source)')).toBeInTheDocument()
  expect(screen.queryByText(/Check it before you accept/)).not.toBeInTheDocument()
})

test('only the owner sees Publish', async () => {
  server.use(...doneTask({ ...OWNED, owner_id: 9, is_owner: false, my_roles: ['editor', 'member'] }))
  renderApp('/tasks/11')
  expect(await screen.findByRole('heading', { name: 'Result · Revision 1' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
})

test('anyone reads the feed and a publisher page without login', async () => {
  const listed = { id: 3, title: DETAIL.title, description: DETAIL.description, published_at: DETAIL.published_at, publisher: PUBLISHER }
  const asked: (string | null)[] = []
  server.use(
    http.get(`${API}/publications`, ({ request }) => {
      asked.push(new URL(request.url).searchParams.get('publisher_id'))
      return HttpResponse.json([listed])
    }),
    http.get(`${API}/publishers/4`, () => HttpResponse.json(PUBLISHER)),
  )
  renderApp('/feed')
  const user = userEvent.setup()
  expect(await screen.findByRole('link', { name: 'Why is the sky blue?' })).toHaveAttribute('href', '/publications/3')
  await user.click(screen.getByRole('link', { name: 'Sky Lab' }))
  expect(await screen.findByText('Notes about the sky.')).toBeInTheDocument()
  expect(asked).toEqual([null, '4'])
})

test('server search finds a publication beyond the first page and keeps compact view', async () => {
  const user = userEvent.setup()
  const page = Array.from({ length: 50 }, (_, id) => ({ ...DETAIL, id, title: 'Paper ' + id }))
  server.use(http.get(`${API}/publications`, ({ request }) =>
    HttpResponse.json(new URL(request.url).searchParams.get('q') === 'rain'
      ? [{ ...DETAIL, id: 101, title: 'Rainfall' }] : page),
  ))
  renderApp('/feed')
  expect(await screen.findByRole('button', { name: 'Summaries' })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findAllByRole('article')).toHaveLength(50)
  expect(screen.getAllByText('A short answer.')).toHaveLength(50)
  expect(document.querySelector('article [data-topic]')).toHaveAttribute('data-topic', 'report')
  await user.click(await screen.findByRole('button', { name: 'Compact' }))
  expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByText('A short answer.')).toBeNull()
  expect(document.querySelector('article [data-topic]')).toBeNull()
  await user.type(screen.getByRole('searchbox'), 'rain')
  expect(screen.getByRole('searchbox')).toHaveFocus()
  expect(await screen.findByRole('link', { name: 'Rainfall' })).toHaveAttribute('href', '/publications/101')
  expect(screen.queryByText('Paper 1')).toBeNull()
})

test('clearing an unmatched query keeps Compact and restores search focus', async () => {
  server.use(http.get(`${API}/publications`, ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get('q') ? [] : [DETAIL])))
  renderApp('/feed?view=list&q=rain')
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Clear filters' }))
  expect(screen.getByRole('searchbox')).toHaveFocus()
  expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByRole('link', { name: DETAIL.title })).toBeVisible()
})

test('search by evidence, rank results and return to the same filters', async () => {
  server.use(
    http.get(`${API}/publications`, ({ request }) => {
      const q = new URL(request.url).searchParams
      return HttpResponse.json(q.get('q') === 'scatter' && q.get('sort') === 'rating' && q.get('evidence') === 'true'
        ? [{ ...DETAIL, quote_count: 2 }] : [])
    }),
    http.get(`${API}/publications/3`, () => HttpResponse.json(DETAIL)),
  )
  renderApp('/feed?q=scatter')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'With quotes' }))
  await user.selectOptions(screen.getByLabelText('Sort publications'), 'rating')
  expect(await screen.findByText('2 quotes')).toBeVisible()
  await user.click(screen.getByRole('link', { name: DETAIL.title }))
  expect(await screen.findByText('Log in to rate')).toBeVisible()
  expect(screen.getByRole('article').querySelector('a')).toHaveAttribute('href', '/feed?q=scatter&evidence=true&sort=rating')
})

test('a reader can change and remove one rating', async () => {
  let score: number | null = 2
  server.use(
    ...signedIn,
    http.get(`${API}/publications/3`, () => HttpResponse.json({
      ...DETAIL, can_rate: true, my_rating: score, rating_average: score, rating_count: score ? 1 : 0,
    })),
    http.put(`${API}/publications/3/rating`, async ({ request }) => {
      score = (await request.json() as { score: number }).score
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete(`${API}/publications/3/rating`, () => {
      score = null
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp('/publications/3')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Rate 5 out of 5' }))
  expect(await screen.findByText('5.0 / 5 · 1 vote')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Remove rating' }))
  expect(await screen.findByText('No ratings yet')).toBeVisible()
})

const METHOD = {
  title: DETAIL.title, input: null, model: 'Demo model', pipeline_name: 'research', pipeline_id: 1,
  pipeline_version_id: 1, version_name: '1.0.0', pipeline_sha256: 'a'.repeat(64),
  origin: { source: 'publication:3', revision: 1, sha256: 'b'.repeat(64) },
  shared_text: [], resource_kinds: [], steps: ['search'], quote_count: 2, source_count: 1, local_only: false,
}

test('a guest sees the method, fingerprints and prompt policy before signing in', async () => {
  server.use(
    http.get(API + '/publications/3', () => HttpResponse.json(DETAIL)),
    http.get(API + '/methods/:source', () => HttpResponse.json(METHOD)),
  )
  renderApp('/publications/3')
  await userEvent.click(await screen.findByRole('button', { name: 'Method and reproduction' }))
  expect(await screen.findByText('a'.repeat(64))).toBeVisible()
  expect(screen.getByText('b'.repeat(64))).toBeVisible()
  expect(screen.getByText(/Original input is private/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Log in to reproduce' })).toHaveAttribute('href', '/login')
})

test('an owner previews the exact text before sharing it', async () => {
  let shared = false
  server.use(
    ...doneTask({ ...OWNED, visibility: 'public' }),
    http.get(API + '/methods/:source', () => HttpResponse.json({
      ...METHOD, origin: { ...METHOD.origin, source: 'work:11' }, input: shared ? DONE.input : null,
    })),
    http.put(API + '/tasks/11/share-input', async ({ request }) => {
      expect(await request.json()).toEqual({ revision: 1, shared: true })
      shared = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp('/tasks/11')
  await userEvent.click(await screen.findByRole('button', { name: 'Method and reproduction' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Review input for sharing' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(within(dialog).getByText(DONE.input)).toBeVisible()
  expect(shared).toBe(false)
  await userEvent.click(within(dialog).getByRole('button', { name: 'Share input' }))
  expect(await screen.findByRole('button', { name: 'Stop sharing input' })).toBeVisible()
})

test('a result-only article offers a private fork without exposing a method', async () => {
  server.use(http.get(API + '/publications/3', () => HttpResponse.json({ ...DETAIL, method_available: false })))
  renderApp('/publications/3')
  expect(await screen.findByRole('link', { name: 'Log in to build on this publication' })).toHaveAttribute('href', '/login')
  expect(screen.queryByRole('button', { name: 'Method and reproduction' })).not.toBeInTheDocument()
})

test('open a branch and compare an independent result with its parent', async () => {
  const parent = { ref: 'publication:3', title: DETAIL.title, date: DETAIL.published_at, publisher: 'Sky Lab', archived: false }
  const metrics = { ref: parent.ref, title: parent.title, claims: 1, quotes: 1, sources: 1, unsourced: 0,
    usage: null, votes: 0, rating: null, publisher: 'Sky Lab' }
  server.use(
    http.get(API + '/publications/3', () => HttpResponse.json(DETAIL)),
    http.get(API + '/lineage/:source', () => HttpResponse.json({
      focus: parent.ref, truncated: false, nodes: [
        { ...parent, parent: null, relation: null },
        { ...parent, ref: 'work:7', title: 'Repeat study', parent: parent.ref, relation: 'reproduction' },
      ],
    })),
    http.get(API + '/comparisons', ({ request }) => {
      const params = new URL(request.url).searchParams
      expect(params.get('left')).toBe('publication:3')
      expect(params.get('right')).toBe('work:7')
      return HttpResponse.json({
        left: metrics, right: { ...metrics, publisher: null, ref: 'work:7', title: 'Repeat study', quotes: 2 },
        same_result: false, added_claims: [], removed_claims: [], added_sources: [], removed_sources: [],
        added: [{ claim: 'Sky colour', quote: 'Blue light', location: 'https://example.test/sky', placement: null }],
        removed: [], retained: 1, changes: [{ before: 'Old text', after: 'New text', left_line: 2, right_line: 2 }],
      })
    }),
  )
  renderApp('/publications/3')
  await userEvent.click(await screen.findByRole('button', { name: 'Research tree' }))
  expect(await screen.findByRole('link', { name: 'Repeat study' })).toHaveAttribute('href', '/works/7')
  await userEvent.click(screen.getByRole('link', { name: 'Compare with parent' }))
  expect(await screen.findByText('New text')).toBeVisible()
  expect(screen.getByText('Old text')).toBeVisible()
  expect(screen.getByText('Sky Lab')).toBeVisible()
  await userEvent.click(screen.getByRole('tab', { name: 'Evidence' }))
  expect(await screen.findByText('Blue light')).toBeVisible()
  expect(screen.getByText('https://example.test/sky')).toBeVisible()
})
