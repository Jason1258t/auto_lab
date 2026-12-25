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
  await user.click(await screen.findByText('Style'))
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
  await user.click(await screen.findByRole('button', { name: 'Star Editorial' }))
  expect(await screen.findByRole('button', { name: 'Unstar Editorial' })).toHaveTextContent('4')
  await user.click(screen.getByText('@bob'))
  await user.click(await screen.findByRole('button', { name: 'Unstar Editorial' }))
  expect(author).toBe('@bob')
  expect(await screen.findByRole('button', { name: 'Star Editorial' })).toHaveTextContent('3')
})
