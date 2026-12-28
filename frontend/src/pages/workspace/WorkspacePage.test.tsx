// The workspace list and one workspace page, through the whole app with a
// fake backend.
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import type { Workspace } from '@/entities/workspace'
import { API, apiError, server, signedIn } from '@/test/server'
import { renderApp } from '@/test/render'

const MINE: Workspace = {
  id: 7,
  name: 'Sky research',
  description: 'Why is the sky blue?',
  visibility: 'private',
  owner_id: 1,
  archived_at: null,
  created_at: '2026-10-07T10:00:00Z',
  is_owner: true,
  my_roles: [],
}
const FREE: Workspace = {
  ...MINE,
  id: 9,
  name: 'Old notes',
  visibility: 'public',
  owner_id: null,
  archived_at: '2026-10-01T10:00:00Z',
  is_owner: false,
}

beforeEach(() => {
  server.use(
    http.get(`${API}/workspaces/:id/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/workspaces/:id/resources`, () => HttpResponse.json([])),
    http.get(`${API}/workspaces/9/works`, () => HttpResponse.json([])),
  )
})

test('the tabs load my, public and free workspaces', async () => {
  const scopes: (string | null)[] = []
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces`, ({ request }) => {
      const scope = new URL(request.url).searchParams.get('scope')
      scopes.push(scope)
      return HttpResponse.json(scope === 'free' ? [FREE] : [MINE])
    }),
  )
  renderApp('/workspaces')
  expect(await screen.findByText('Sky research')).toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('tab', { name: 'Free to take' }))
  expect(await screen.findByText('Old notes')).toBeInTheDocument()
  expect(scopes).toEqual(['mine', 'free'])
})

test('a new workspace opens its page', async () => {
  let sent: unknown = null
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces`, () => HttpResponse.json([])),
    http.post(`${API}/workspaces`, async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ ...MINE, id: 8, name: 'Bees', description: null }, { status: 201 })
    }),
    http.get(`${API}/workspaces/8`, () => HttpResponse.json({ ...MINE, id: 8, name: 'Bees', description: null })),
  )
  renderApp('/workspaces')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New workspace' }))
  await user.type(screen.getByLabelText('Name'), '  Bees ')
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'New workspace' }))

  expect(await screen.findByRole('heading', { name: 'Bees' })).toBeInTheDocument()
  expect(sent).toEqual({ name: 'Bees', description: '' })
})

test('the owner edits the name and description', async () => {
  let current = MINE
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(current)),
    http.patch(`${API}/workspaces/7`, async ({ request }) => {
      current = { ...current, ...((await request.json()) as object), description: null }
      return HttpResponse.json(current)
    }),
  )
  renderApp('/workspaces/7')
  const user = userEvent.setup()
  expect(await screen.findByText('Why is the sky blue?')).toBeInTheDocument()
  await user.click(screen.getByRole('tab', { name: 'Settings' }))
  await user.click(screen.getByRole('button', { name: 'Edit name and description' }))
  const name = screen.getByLabelText('Name')
  expect(name).toHaveValue('Sky research')
  await user.clear(name)
  await user.type(name, 'Blue sky')
  await user.clear(screen.getByLabelText('Description'))
  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('heading', { name: 'Blue sky' })).toBeInTheDocument()
  expect(screen.queryByText('Why is the sky blue?')).not.toBeInTheDocument()
})

test('archive asks first and shows the error from the backend', async () => {
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(MINE)),
    http.post(`${API}/workspaces/7/archive`, () =>
      apiError(409, 'workspace_archived', 'The workspace is archived (read-only)'),
    ),
  )
  renderApp('/workspaces/7')
  const user = userEvent.setup()
  await user.click(await screen.findByText('More actions'))
  await user.click(await screen.findByRole('button', { name: 'Archive' }))
  const dialog = screen.getByRole('alertdialog')
  expect(within(dialog).getByText('Archive “Sky research”?')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Archive' }))
  expect(await within(dialog).findByText('This workspace is archived. It is read-only.')).toBeInTheDocument()
})

test('a free workspace can be taken', async () => {
  let current = FREE
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/9`, () => HttpResponse.json(current)),
    http.post(`${API}/workspaces/9/take`, () => {
      current = { ...FREE, owner_id: 1, archived_at: null, is_owner: true }
      return HttpResponse.json(current)
    }),
  )
  renderApp('/workspaces/9')
  const user = userEvent.setup()
  expect(await screen.findByText('This workspace is archived. It is read-only.')).toBeInTheDocument()
  expect(screen.queryByRole('tab', { name: 'Settings' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Take' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Take' }))

  expect(await screen.findByRole('tab', { name: 'Settings' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Take' })).not.toBeInTheDocument()
})

test('an unknown workspace shows a clear message', async () => {
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/404`, () => apiError(404, 'workspace_not_found', 'Workspace 404 not found')),
  )
  renderApp('/workspaces/404')
  expect(
    await screen.findByText('This workspace does not exist, or you have no access to it.'),
  ).toBeInTheDocument()
})

test('workspace setup opens the cloud and connects only the selected account gateway', async () => {
  let linked = false
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces`, () => HttpResponse.json([])),
    http.post(`${API}/workspaces`, () => HttpResponse.json(MINE, { status: 201 })),
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(MINE)),
    http.get(`${API}/gateways/endpoints`, () => HttpResponse.json([])),
    http.get(`${API}/models`, () => HttpResponse.json([])),
    http.get(`${API}/gateways`, () => HttpResponse.json([{
      id: 8, name: 'Writing', adapter: 'anthropic', has_key: true, models: [], workspace_ids: linked ? [7] : [9],
    }])),
    http.put(`${API}/gateways/8/workspaces/7`, () => {
      linked = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp('/workspaces')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New workspace' }))
  await user.type(screen.getByLabelText('Name'), MINE.name)
  await user.click(screen.getByRole('checkbox', { name: /Open settings/ }))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'New workspace' }))
  await user.click(await screen.findByRole('button', { name: 'API gateways' }))
  await user.click(await screen.findByRole('button', { name: 'Connect' }))
  expect(await screen.findByText('Connected to Sky research')).toBeVisible()
  expect(screen.queryByText('Workspace #9')).toBeNull()
})

test('the owner can connect a catalog module or a private server without sending a task', async () => {
  const calls: unknown[] = []
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(MINE)),
    http.get(`${API}/workspaces/7/modules`, () => HttpResponse.json({
      modules: [{ alias: 'papers', kind: 'mcp_search', tool: 'paper.search' }],
    })),
    http.get(`${API}/workspaces/7/cloud/servers`, () => HttpResponse.json([])),
    ...['resources', 'cloud/servers'].map((route) => http.post(`${API}/workspaces/7/${route}`, async ({ request }) => {
      calls.push(await request.json())
      return HttpResponse.json({ id: 12 }, { status: 201 })
    })),
  )
  renderApp('/workspaces/7?tab=settings&section=mcp')
  const user = userEvent.setup()
  expect(await screen.findByText(/SearxNG · Built-in/)).toBeVisible()
  await user.click(await screen.findByRole('button', { name: 'Connect' }))
  await user.type(screen.getByLabelText('Name'), 'Docs')
  await user.type(screen.getByLabelText('Streamable HTTP endpoint'), 'https://docs.example/mcp')
  await user.type(screen.getByLabelText('MCP tool name'), 'search')
  const token = screen.getByLabelText(/Bearer token/)
  await user.type(token, 'test-only')
  await user.click(screen.getByRole('button', { name: 'Register server' }))
  expect(await screen.findByText(/Registered\. The tool/)).toBeVisible()
  expect(token).toHaveValue('')
  expect(calls).toEqual([
    { kind: 'mcp_search', name: 'papers', content: 'papers' },
    { kind: 'mcp_search', name: 'Docs', endpoint: 'https://docs.example/mcp', tool: 'search', token: 'test-only' },
  ])
})

test('editors can select existing tools but cannot install plugins or register servers', async () => {
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/7`, () => HttpResponse.json({ ...MINE, is_owner: false, my_roles: ['member', 'editor'] })),
    http.get(`${API}/workspaces/7/modules`, () => HttpResponse.json({ modules: [] })),
  )
  renderApp('/workspaces/7?tab=settings&section=plugins')
  expect(await screen.findByText(/Plugins run/)).toBeVisible()
  expect(screen.queryByText('Install plugin')).toBeNull()
  await userEvent.setup().click(screen.getByRole('button', { name: 'MCP servers' }))
  expect(screen.queryByLabelText('Streamable HTTP endpoint')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Edit name and description' })).toBeNull()
})

test('owner can publish, start, test and stop a Python container', async () => {
  const url = `${API}/workspaces/7/cloud/containers`
  const image = { kind: 'python', name: 'Python', image_id: 'sha256:' + '1'.repeat(64) }
  let saved: Record<string, unknown> | undefined
  let enabled = false
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(MINE)),
    http.get(url, () => HttpResponse.json({ online: true, images: [image], deployments: saved
      ? [{ ...saved, resource_id: 12, enabled, state: enabled ? 'ready' : 'stopped' }] : [] })),
    http.post(url, async ({ request }) => {
      saved = await request.json() as Record<string, unknown>
      return HttpResponse.json({ id: 12 }, { status: 201 })
    }),
    http.put(`${url}/12`, async ({ request }) => {
      enabled = (await request.json() as { enabled: boolean }).enabled
      return new HttpResponse(null, { status: 204 })
    }),
    http.post(`${url}/12/test`, async ({ request }) => HttpResponse.json(await request.json())),
  )
  renderApp('/workspaces/7?tab=settings&section=containers')
  const user = userEvent.setup()
  const click = async (name: string) => user.click(await screen.findByRole('button', { name }))
  await click('New container')
  await user.type(screen.getByLabelText('Name'), 'Extract')
  await click('Save container')
  await click('Start')
  expect(saved).toMatchObject({
    source: expect.stringContaining('def run(text)'), kind: 'plugin', image_id: image.image_id,
    manifest: { version: 2, input: 'research.survey_terms', max_chars: 1000 },
  })
  await user.type(await screen.findByLabelText('Sample task text'), 'Input')
  await click('Test run')
  expect(await screen.findByText(/"Input"/)).toBeVisible()
  await click('Stop')
  expect(await screen.findByText('Stopped')).toBeVisible()
})

test('guests can read an archive and sign in before taking it', async () => {
  server.use(
    http.get(`${API}/workspaces/${FREE.id}`, () => HttpResponse.json(FREE)),
    http.get(`${API}/workspaces/${FREE.id}/works`, () => HttpResponse.json([])),
  )
  renderApp(`/workspaces/${FREE.id}`)
  expect(await screen.findByText('No works yet.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Log in to take this lab' })).toHaveAttribute('href', '/login')
})
