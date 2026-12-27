import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { catalog } from '@/entities/library'
import { renderApp } from '@/test/render'
import { API, server, signedIn } from '@/test/server'

const owner = { id: 7, name: 'Owned', is_owner: true, my_roles: [], archived_at: null }
const editor = { ...owner, id: 8, name: 'Editing', is_owner: false, my_roles: ['editor'] }

function openCatalog() {
  const calls: unknown[] = []
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces`, () => HttpResponse.json([
      owner, editor, { ...owner, id: 9, name: 'Old', archived_at: '2026-01-01' },
    ])),
    ...['resources', 'cloud/servers'].map((route) =>
      http.post(`${API}/workspaces/:id/${route}`, async ({ params, request }) => {
        calls.push([params.id, route, await request.json()])
        return HttpResponse.json({ id: 4 }, { status: 201 })
      }),
    ),
  )
  renderApp('/library?tab=catalog&workspace=8')
  return calls
}

test.each([
  ['strategy', 'Search strategy'],
  ['review', 'Code reviewer'],
])('%s installs only the displayed instructions as a skill', async (id, name) => {
  const calls = openCatalog()
  const user = userEvent.setup()
  await user.click(await screen.findByText(name))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByRole('option', { name: 'Editing' })
  expect(dialog.getByLabelText('Workspace')).toHaveValue('8')
  expect(dialog.queryByText('Old')).toBeNull()
  expect(dialog.getByRole('link')).toHaveAttribute('href', expect.stringMatching(/\/blob\/[0-9a-f]{40}\//))
  const item = catalog.find((e) => e.id === id)!
  expect(dialog.getByText(item.content!)).toBeVisible()
  expect(calls).toHaveLength(0)
  await user.click(dialog.getByText('Add to workspace'))
  expect(await dialog.findByText('Open workspace')).toHaveAttribute('href', '/workspaces/8')
  expect(calls).toEqual([['8', 'resources', { name: item.name, kind: 'skill', content: item.content }]])
})

test('plugins only offer active owned workspaces even with an editor URL', async () => {
  const calls = openCatalog()
  const user = userEvent.setup()
  await user.selectOptions(await screen.findByLabelText('Filter by type'), 'plugin')
  expect(screen.queryByText('Code reviewer')).toBeNull()
  await user.click(screen.getByText('Numbered requirements'))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByText('Owned')
  expect(dialog.queryByText('Editing')).toBeNull()
  expect(dialog.queryByText('Old')).toBeNull()
  expect(dialog.getByText('Add to workspace')).toBeDisabled()
  await user.selectOptions(dialog.getByLabelText('Workspace'), '7')
  await user.click(dialog.getByText('Add to workspace'))
  await dialog.findByText('Open workspace')
  expect(calls).toEqual([['7', 'resources', {
    name: 'numbered-brief v1', kind: 'plugin',
    content: JSON.stringify({ version: 1, input: 'coding.limit_spec', operation: 'number_lines', max_chars: 1600 }, null, 2),
  }]])
})

test('an explicit owner action registers the checked endpoint and tool without credentials', async () => {
  const calls = openCatalog()
  const user = userEvent.setup()
  await user.type(await screen.findByRole('searchbox'), 'cloudflare')
  expect(screen.queryByText('Python naming')).toBeNull()
  await user.click(screen.getByText('Cloudflare Docs'))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByText('Owned')
  expect(dialog.getByText(/sends queries to Cloudflare/)).toBeVisible()
  expect(dialog.queryByText('Editing')).toBeNull()
  expect(dialog.getByText('Register server')).toBeDisabled()
  await user.selectOptions(dialog.getByLabelText('Workspace'), '7')
  expect(calls).toHaveLength(0)
  await user.click(dialog.getByText('Register server'))
  await dialog.findByText('Open workspace')
  expect(calls).toEqual([['7', 'cloud/servers', {
    name: 'cloudflare-docs v1', kind: 'mcp_search', endpoint: 'https://docs.mcp.cloudflare.com/mcp',
    tool: 'search_cloudflare_documentation', token: null,
  }]])
})
