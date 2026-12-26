import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { renderApp } from '@/test/render'
import { API, server, signedIn } from '@/test/server'

const lab = { id: 2, name: 'Cloud lab', visibility: 'public', archived_at: null, is_owner: true, my_roles: [] }
const created_at = '2026-10-07T10:00:00Z'

test('guests can discover public labs without reading a private list', async () => {
  const scopes: string[] = []
  server.use(
    http.get(`${API}/publications`, () => HttpResponse.json([])),
    http.get(`${API}/workspaces`, ({ request }) => {
      scopes.push(new URL(request.url).searchParams.get('scope')!)
      return HttpResponse.json([{ ...lab, is_owner: false }])
    }),
  )
  renderApp()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('link', { name: 'Public labs' }))
  expect(await screen.findByRole('link', { name: /Cloud lab/ })).toHaveAttribute('href', '/workspaces/2')
  expect(scopes).toEqual(['public'])
  expect(screen.queryByText('New workspace')).toBeNull()
})

test('the workspace switcher changes recent tasks and respects task permissions', async () => {
  server.use(...signedIn,
    http.get(`${API}/publications`, () => HttpResponse.json([])),
    http.get(`${API}/workspaces`, () => HttpResponse.json([lab, { ...lab, id: 3, name: 'Sea lab', is_owner: false, my_roles: ['member'] }])),
    http.get(`${API}/workspaces/:id/tasks`, ({ params }) => HttpResponse.json([{
      id: 12, title: params.id === '2' ? 'Clouds' : 'Tides', status: 'draft', pipeline_name: 'research', created_at,
    }])),
  )
  renderApp()
  const user = userEvent.setup()
  expect(await screen.findByText('Clouds')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New task' })).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Active workspace'), '3')
  expect(await screen.findByText('Tides')).toBeInTheDocument()
  expect(screen.queryByText('Clouds')).toBeNull()
  expect(screen.queryByRole('button', { name: 'New task' })).toBeNull()
  expect(screen.getByRole('link', { name: /All tasks/ })).toHaveAttribute('href', '/workspaces/3')
})

function publication(id: number, title: string) {
  return {
    id, title, description: null, published_at: created_at,
    publisher: { id: 1, name: 'Open Lab', created_at, description: null },
  }
}

test('the first publication leads and different topics from the latest twelve follow', async () => {
  const papers = [
    publication(1, 'Night sky'), publication(2, 'Solar system'), publication(3, 'Леса Европы'),
    publication(4, 'Robots in the field'), publication(5, 'Ocean currents'),
  ]
  server.use(http.get(`${API}/publications`, () => HttpResponse.json(papers)))
  renderApp()
  const stories = await screen.findAllByRole('article')
  expect(stories.map((story) => story.querySelector('[data-topic]')?.getAttribute('data-topic')))
    .toEqual(['telescope', 'plant', 'robot', 'globe'])
  expect(screen.getByRole('link', { name: 'Night sky' })).toHaveAttribute('href', '/publications/1')
  expect(screen.getByRole('link', { name: 'All publications' })).toHaveAttribute('href', '/feed')
  expect(screen.getAllByRole('link', { name: 'Open Lab' })[0]).toHaveAttribute('href', '/publishers/1')
  expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup')
})

test.each([1, 2, 3, 5, 12])('a single topic can fill the spotlight from %i publications', async (count) => {
  const papers = Array.from({ length: count }, (_, i) => publication(i, 'Telescope ' + i))
  if (count === 12) papers.push(publication(12, 'Rare plants'))
  server.use(http.get(`${API}/publications`, () => HttpResponse.json(papers)))
  renderApp()
  const stories = await screen.findAllByRole('article')
  expect(stories.map(story => story.querySelector('h2')?.textContent))
    .toEqual(papers.slice(0, 4).map(p => p.title))
})
