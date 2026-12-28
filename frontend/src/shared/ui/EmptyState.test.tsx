import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'

import { renderApp } from '@/test/render'
import { API, server, signedIn } from '@/test/server'

test.each([
  ['/labs', 'workspaces', 'No public workspaces yet.', 'lab'],
  ['/feed', 'publications', 'Nothing is published yet.', 'journals'],
  ['/workspaces/7', 'workspaces/7/tasks', 'No tasks yet.', 'checklist'],
  ['/workspaces/7?tab=files', 'workspaces/7/files', 'No files yet.', 'tray'],
  ['/workspaces/7?tab=works', 'workspaces/7/works', 'No works yet.', 'reports'],
])('%s keeps its empty message and hides the drawing from screen readers', async (path, list, message, drawing) => {
  if (path.startsWith('/workspaces/')) {
    server.use(...signedIn, http.get(`${API}/workspaces/7`, () => HttpResponse.json({
      id: 7, name: 'Sky lab', visibility: 'private', is_owner: true, my_roles: [], archived_at: null,
    })))
  }
  server.use(http.get(`${API}/${list}`, () => HttpResponse.json([])))
  const { container } = renderApp(path)
  expect(await screen.findByText(message)).toBeVisible()
  expect(container.querySelector(`svg[data-illustration="${drawing}"]`)).toHaveAttribute('aria-hidden', 'true')
})

test('an unmatched publication search keeps the search controls without an empty drawing', async () => {
  server.use(http.get(`${API}/publications`, ({ request }) => {
    expect(new URL(request.url).searchParams.get('q')).toBe('stars')
    return HttpResponse.json([])
  }))
  const { container } = renderApp('/feed?q=stars')
  expect(await screen.findByRole('status')).toHaveTextContent('No matching publications')
  expect(screen.getByRole('searchbox')).toHaveValue('stars')
  expect(container.querySelector('[data-illustration]')).toBeNull()
})
