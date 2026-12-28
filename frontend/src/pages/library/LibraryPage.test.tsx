import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { renderApp } from '@/test/render'
import { API, server, signedIn } from '@/test/server'

const item = { id: 8, name: 'Style', kind: 'skill', version: 1, content: 'Keep it brief.' }

test('personal items require a separate confirmation to publish', async () => {
  let posts = 0
  server.use(
    ...signedIn,
    http.get(`${API}/library`, () => HttpResponse.json([item])),
    http.get(`${API}/workspaces`, () => HttpResponse.json([])),
    http.post(`${API}/library/8/publish`, () => {
      posts++
      return HttpResponse.json({ ...item, author: 'ann', mine: true }, { status: 201 })
    }),
  )
  renderApp('/library')
  const user = userEvent.setup()
  await user.click(await screen.findByText('Style'))
  const dialog = within(screen.getByRole('dialog'))
  await user.click(dialog.getByText('Review for publication'))
  expect(dialog.getByText(item.content)).toBeInTheDocument()
  expect(posts).toBe(0)
  await user.click(dialog.getByText('Publish to community'))
  expect(await screen.findByRole('status')).toHaveTextContent('Published to the community')
  expect(posts).toBe(1)
})

test('viewing a community module never supplies a private endpoint', async () => {
  server.use(
    ...signedIn,
    http.get(`${API}/library`, () => HttpResponse.json([])),
    http.get(`${API}/community`, () => HttpResponse.json([
      { ...item, title: item.name, package_id: 3, starred: false, star_count: 0, kind: 'mcp_search', content: 'docs.search', author: 'bob', mine: false },
    ])),
    http.get(`${API}/workspaces`, () => HttpResponse.json([])),
  )
  renderApp('/library')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('tab', { name: 'Community' }))
  await user.click(await screen.findByRole('button', { name: /MCP search.*Style/ }))
  expect(screen.getByLabelText('Connection alias')).toHaveValue('')
  expect(screen.getByText('Add to workspace')).toBeDisabled()
  expect(screen.queryByText('Withdraw release')).toBeNull()
})

test('stars belong to the package and author clicks filter the catalog', async () => {
  let starred = false
  let author = ''
  const release = { ...item, title: 'Editorial', package_id: 17, author: 'bob', author_display_name: 'Bob', mine: false }
  server.use(
    ...signedIn,
    http.get(`${API}/library`, () => HttpResponse.json([])),
    http.get(`${API}/community`, ({ request }) => {
      author = new URL(request.url).searchParams.get('author') ?? ''
      return HttpResponse.json([{ ...release, starred, star_count: starred ? 4 : 3 }])
    }),
    http.put(`${API}/community/packages/17/star`, () => {
      starred = true
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete(`${API}/community/packages/17/star`, () => {
      starred = false
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp('/library')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('tab', { name: 'Community' }))
  await user.click(await screen.findByRole('button', { name: 'Star 3 Editorial' }))
  expect(await screen.findByRole('button', { name: 'Unstar 4 Editorial' })).toHaveTextContent('4')
  await user.click(screen.getByText('@bob'))
  await user.click(await screen.findByRole('button', { name: 'Unstar 4 Editorial' }))
  expect(author).toBe('@bob')
  expect(await screen.findByRole('button', { name: 'Star 3 Editorial' })).toHaveTextContent('3')
})

test('a workspace copy can match a named pipeline input without changing the source', async () => {
  let body: unknown
  server.use(...signedIn,
    http.get(`${API}/library`, () => HttpResponse.json([item])),
    http.get(`${API}/workspaces`, () => HttpResponse.json([{ id: 7, name: 'Lab', is_owner: true, my_roles: [], archived_at: null }])),
    http.get(`${API}/pipelines`, () => HttpResponse.json([{ id: 1, name: 'research', version_id: 3 }])),
    http.get(`${API}/workspaces/7/pipelines/1/inputs`, () => HttpResponse.json({
      format: 2, inputs: [{ name: 'style', kind: 'skill', required: false, choices: [], steps: ['write'], max_chars: 100 }],
    })),
    http.post(`${API}/workspaces/7/resources`, async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ id: 10 })
    }),
  )
  renderApp('/library')
  const user = userEvent.setup()
  await user.click(await screen.findByText('Style'))
  const dialog = within(screen.getByRole('dialog'))
  await user.selectOptions(dialog.getByLabelText('Workspace'), '7')
  await user.selectOptions(await dialog.findByLabelText(/Match a pipeline/), '1')
  await user.selectOptions(await dialog.findByLabelText(/Use this input/), 'style')
  await user.click(dialog.getByText('Add to workspace'))
  expect(await dialog.findByRole('link', { name: 'Open workspace' })).toHaveAttribute('href', '/workspaces/7')
  expect(body).toEqual({ name: 'style v1', kind: 'skill', content: 'Keep it brief.' })
})

test('community search can recover from a server filter with no results', async () => {
  server.use(
    ...signedIn,
    http.get(`${API}/community`, ({ request }) => {
      const params = new URL(request.url).searchParams
      return HttpResponse.json(params.get('starred') === 'true' ? [] : [
        { ...item, title: item.name, package_id: 3, starred: false, star_count: 0, author: 'bob', mine: false },
      ])
    }),
  )
  renderApp('/library?tab=community')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Starred' }))
  const reset = await screen.findByRole('button', { name: 'Clear filters' })
  expect(document.querySelector('[data-illustration]')).toBeNull()
  await user.click(reset)
  expect(await screen.findByRole('button', { name: /Skill.*Style/ })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Starred' })).toHaveAttribute('aria-pressed', 'false')
})

test('a pinned agent release can become an attributed private copy', async () => {
  const agent = { ...item, title: 'Editor', kind: 'agent', version: 7, author: 'bob', mine: false }
  let saved: unknown
  server.use(...signedIn,
    http.get(`${API}/community`, () => HttpResponse.json([])),
    http.get(`${API}/community/8`, () => HttpResponse.json(agent)),
    http.get(`${API}/workspaces`, () => HttpResponse.json([])),
    http.post(`${API}/library`, async ({ request }) => {
      saved = await request.json()
      return HttpResponse.json({ ...item, id: 90 }, { status: 201 })
    }),
  )
  renderApp('/library?tab=community&release=8')
  const user = userEvent.setup()
  const dialog = within(await screen.findByRole('dialog'))
  await user.click(dialog.getByText('Make a private copy'))
  await user.click(dialog.getByText('Save privately'))
  expect(saved).toEqual({ name: item.name, content: item.content, kind: 'agent', version: 1, source_release_id: 8 })
})
