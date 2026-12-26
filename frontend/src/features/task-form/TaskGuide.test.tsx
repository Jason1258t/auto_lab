import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { renderApp } from '@/test/render'
import { API, server, signedIn } from '@/test/server'

const workspace = {
  id: 7, name: 'Sky', is_owner: true, owner_id: 1, my_roles: [], archived_at: null,
  created_at: '2026-10-07T10:00:00Z', visibility: 'private',
}

beforeEach(() => {
  server.use(
    ...signedIn,
    http.get(`${API}/workspaces/7`, () => HttpResponse.json(workspace)),
    http.get(`${API}/workspaces/7/members`, () => HttpResponse.json([])),
  )
})

test('the tip follows the pipeline and its first missing input without changing the selection', async () => {
  const slot = { name: 'style', kind: 'skill', required: true, steps: ['write'], max_chars: null }
  server.use(
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/models`, () => HttpResponse.json([
      { id: 1, name: 'Local', available: true },
      { id: 2, name: 'Second', available: true },
    ])),
    http.get(`${API}/pipelines`, () => HttpResponse.json([
      { id: 1, name: 'research', version_id: 1 },
      { id: 2, name: 'refactor', version_id: 2 },
      { id: 3, name: 'search_plan', version_id: 3 },
    ])),
    http.get(`${API}/workspaces/7/pipelines/:id/inputs`, ({ params }) => HttpResponse.json({
      format: 2, inputs: params.id === '3' ? [] : [{ ...slot, choices: params.id === '1' ? [8] : [] }],
    })),
    http.get(`${API}/workspaces/7/resources`, () =>
      HttpResponse.json([{ id: 8, name: 'style', kind: 'skill', content: 'Keep it brief.' }]),
    ),
  )
  const user = userEvent.setup()
  renderApp('/workspaces/7')
  await user.click(await screen.findByRole('button', { name: 'New task' }))
  const dialog = within(screen.getByRole('dialog'))
  const toggle = dialog.getByRole('button', { name: 'Task tip', expanded: false })
  const tip = document.getElementById(toggle.getAttribute('aria-controls')!)
  expect(tip).not.toBeVisible()
  await waitFor(() => expect(dialog.getByLabelText('Title')).toHaveFocus())
  await user.tab({ shift: true })
  expect(toggle).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(await dialog.findByText(/Ask a focused question/)).toBeVisible()
  await user.selectOptions(dialog.getByLabelText('Pipeline'), 'refactor')
  expect(tip).toHaveTextContent(/Python file/)
  await user.type(dialog.getByLabelText('Task'), 'pass')
  expect(tip).toHaveTextContent(/short title/)
  await user.type(dialog.getByLabelText('Title'), 'Sky')
  expect(await dialog.findByText(/No workspace resource matches/)).toBeVisible()
  await user.selectOptions(dialog.getByLabelText('Pipeline'), 'research')
  expect(await dialog.findByText(/select a match for “style”/)).toBeVisible()
  const submit = dialog.getByRole('button', { name: 'New task' })
  expect(submit).toBeDisabled()
  await user.click(dialog.getByText('Workspace resources (0)'))
  await user.click(await dialog.findByRole('checkbox', { name: /style/ }))
  expect(tip).toHaveTextContent(/clears your selection/)
  expect(submit).toBeEnabled()
  await user.selectOptions(dialog.getByLabelText('Pipeline'), 'search_plan')
  expect(dialog.getByText('Workspace resources (0)')).toBeVisible()
  expect(await dialog.findByText(/draft with “Local”/)).toBeVisible()
  await user.selectOptions(dialog.getByLabelText('Model'), 'Second')
  expect(tip).toHaveTextContent(/draft with “Second”/)
})

test('the edit tip works with Space and Enter and saving still sends just the edited fields', async () => {
  const draft = {
    id: 11, workspace_id: 7, title: 'Sky', input: 'Explain scattering.', status: 'draft',
    pipeline_name: 'research', created_at: workspace.created_at, plan: [], steps: [], reviewer_id: 1,
  }
  let sent: unknown
  server.use(
    http.get(`${API}/tasks/11`, () => HttpResponse.json(draft)),
    http.get(`${API}/tasks/11/calls`, () => HttpResponse.json([])),
    http.get(`${API}/tasks/11/reviews`, () => HttpResponse.json([])),
    http.patch(`${API}/tasks/11`, async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json(draft)
    }),
  )
  const user = userEvent.setup()
  renderApp('/tasks/11')
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  const dialog = within(screen.getByRole('dialog'))
  await waitFor(() => expect(dialog.getByLabelText('Title')).toHaveFocus())
  await user.tab({ shift: true })
  expect(dialog.getByRole('button', { name: 'Task tip' })).toHaveFocus()
  await user.keyboard(' ')
  expect(dialog.getByText(/“research”/)).toBeVisible()
  await user.keyboard('{Enter}')
  expect(dialog.getByRole('button', { name: 'Task tip', expanded: false })).toHaveFocus()
  expect(sent).toBeUndefined()
  await user.type(dialog.getByLabelText('Title'), ' blue')
  await user.click(dialog.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(sent).toEqual({ title: 'Sky blue', input: draft.input }))
})
