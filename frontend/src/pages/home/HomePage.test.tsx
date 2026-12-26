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
