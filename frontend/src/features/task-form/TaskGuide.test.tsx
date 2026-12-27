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
      { id: 1, provider_id: 1, provider_name: 'Ollama', name: 'Local', available: true },
      { id: 2, provider_id: 1, provider_name: 'Ollama', name: 'Second', available: true },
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
  await waitFor(() => expect(dialog.getByLabelText('What would you like to do?')).toHaveFocus())
  await user.tab({ shift: true })
  expect(toggle).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await user.selectOptions(dialog.getByLabelText('What would you like to do?'), '1')
  expect(await dialog.findByText(/Ask a focused question/)).toBeVisible()
  await user.selectOptions(dialog.getByLabelText('What would you like to do?'), '2')
  expect(tip).toHaveTextContent(/Python file/)
  await user.type(dialog.getByLabelText('Task'), 'pass')
  expect(tip).toHaveTextContent(/short title/)
  await user.type(dialog.getByLabelText('Title'), 'Sky')
  expect(await dialog.findByText(/No workspace resource matches/)).toBeVisible()
  await user.selectOptions(dialog.getByLabelText('What would you like to do?'), '1')
  expect(await dialog.findByText(/select a match for “style”/)).toBeVisible()
  const submit = dialog.getByRole('button', { name: 'Save draft' })
  expect(submit).toBeDisabled()
  await user.click(dialog.getByText('Workspace resources · 0 selected'))
  await user.click(await dialog.findByRole('checkbox', { name: /style/ }))
  expect(tip).toHaveTextContent(/choices stay visible/)
  await user.selectOptions(dialog.getByLabelText('Model'), 'Local')
  expect(submit).toBeEnabled()
  await user.selectOptions(dialog.getByLabelText('What would you like to do?'), '3')
  await user.click(await dialog.findByRole('button', { name: 'Remove incompatible items' }))
  expect(dialog.getByText('Workspace resources · 0 selected')).toBeVisible()
  expect(await dialog.findByText(/draft with “Local”/)).toBeVisible()
  await user.selectOptions(dialog.getByLabelText('Model'), 'Second')
  expect(tip).toHaveTextContent(/draft with “Second”/)
})

test('the edit tip works with Space and Enter and saving still sends just the edited fields', async () => {
  const draft = {
    allowed_actions: ['edit'], blocked_actions: {}, work_revision: null,
    id: 11, workspace_id: 7, provider_id: 1, model_id: 1, title: 'Sky', input: 'Explain scattering.', status: 'draft',
    pipeline_name: 'research', created_at: workspace.created_at, plan: [], steps: [], reviewer_id: 1,
  }
  let sent: unknown
  server.use(
    http.get(API + '/pipelines', () => HttpResponse.json([{ id: 1, name: 'research', version_id: 1 }])),
    http.get(API + '/workspaces/7/pipelines/1/inputs', () => HttpResponse.json({ format: 1, inputs: [] })),
    http.get(`${API}/models`, () => HttpResponse.json([{ id: 1, provider_id: 1, name: 'Local', available: true }])),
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

test('provider choice scopes models and changing provider clears the previous model', async () => {
  let sent: unknown
  server.use(
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/pipelines`, () => HttpResponse.json([{ id: 1, name: 'research', version_id: 1 }])),
    http.get(`${API}/workspaces/7/pipelines/1/inputs`, () => HttpResponse.json({ format: 1, inputs: [] })),
    http.get(`${API}/models`, ({ request }) => {
      expect(new URL(request.url).searchParams.get('workspace_id')).toBe('7')
      return HttpResponse.json([
        { id: 1, provider_id: 1, provider_name: 'Ollama', name: 'Local', available: true },
        { id: 2, provider_id: 7, provider_name: 'NVIDIA', name: 'Shared', available: true },
        { id: 3, provider_id: 8, provider_name: 'Sybil', name: 'Shared', available: true },
        { id: 4, provider_id: 8, provider_name: 'Sybil', name: 'Other', available: true },
      ])
    }),
    http.post(`${API}/workspaces/7/tasks`, async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ error: { code: 'model_unavailable', message: 'Unavailable' } }, { status: 409 })
    }),
  )
  const user = userEvent.setup()
  renderApp('/workspaces/7')
  await user.click(await screen.findByRole('button', { name: 'New task' }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Title'), 'Sky')
  await user.type(dialog.getByLabelText('Task'), 'Explain scattering')
  const provider = dialog.getByLabelText('Model provider')
  const model = dialog.getByLabelText('Model')
  const submit = dialog.getByRole('button', { name: 'Save draft' })
  expect(model).toBeDisabled()
  expect(submit).toBeDisabled()
  await user.selectOptions(provider, 'NVIDIA')
  expect(model).toHaveValue('2')
  expect(within(model).getAllByRole('option')).toHaveLength(1)
  await user.selectOptions(provider, 'Sybil')
  expect(model).toHaveValue('')
  expect(submit).toBeDisabled()
  expect(within(model).queryByText('Local')).not.toBeInTheDocument()
  await user.selectOptions(model, 'Shared')
  await user.click(submit)
  await waitFor(() => expect(sent).toMatchObject({ provider_id: 8, model_id: 3 }))
})

test('a personal skill can be installed from the draft and still needs an explicit task selection', async () => {
  const rows: unknown[] = []
  let sent: unknown
  server.use(
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/models`, () => HttpResponse.json([{ id: 1, provider_id: 1, name: 'Local', available: true }])),
    http.get(`${API}/pipelines`, () => HttpResponse.json([{ id: 1, name: 'research', version_id: 1 }])),
    http.get(`${API}/workspaces/7/pipelines/1/inputs`, () => HttpResponse.json({
      format: 2, inputs: [{ kind: 'skill', name: 'style', steps: ['write'], max_chars: 50, required: false, choices: rows.length ? [9] : [] }],
    })),
    http.get(`${API}/library`, () => HttpResponse.json([{ id: 5, name: 'Brief', content: 'Keep it brief.', version: 2, kind: 'skill' }])),
    http.get(`${API}/workspaces/7/resources`, () => HttpResponse.json(rows)),
    http.post(`${API}/workspaces/7/resources`, async ({ request }) => {
      const row = { ...await request.json() as object, id: 9 }
      rows.push(row)
      return HttpResponse.json(row)
    }),
    http.post(`${API}/workspaces/7/tasks`, async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ error: { code: 'model_unavailable', message: 'Unavailable' } }, { status: 409 })
    }),
  )
  renderApp('/workspaces/7')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New task' }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Title'), 'Sky')
  await user.type(dialog.getByLabelText('Task'), 'Write')
  await user.click(dialog.getByRole('button', { name: 'Add my own' }))
  await user.selectOptions(await screen.findByLabelText('Source'), 'Personal')
  await user.selectOptions(screen.getByLabelText('Select a library item'), await screen.findByRole('option', { name: /Brief/ }))
  await user.click(screen.getByRole('button', { name: 'Add to workspace' }))
  const selected = await dialog.findByRole('checkbox', { name: /style v2/ })
  expect(selected).not.toBeChecked()
  expect(rows).toEqual([{ name: 'style v2', content: 'Keep it brief.', kind: 'skill', id: 9 }])
  expect(sent).toBeUndefined()
  await user.click(selected)
  await user.click(dialog.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(sent).toMatchObject({ title: 'Sky', input: 'Write', resource_ids: [9] }))
})

test('the draft offers only profiles for the selected slot and requires a separate checkbox', async () => {
  const rows: unknown[] = []
  server.use(
    http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
    http.get(`${API}/models`, () => HttpResponse.json([{ id: 1, provider_id: 1, name: 'Local', available: true }])),
    http.get(`${API}/pipelines`, () => HttpResponse.json([{ id: 1, name: 'research', version_id: 1 }])),
    http.get(`${API}/workspaces/7/pipelines/1/inputs`, () => HttpResponse.json({
      format: 2, inputs: [{
        kind: 'skill', name: 'research.quote_check', steps: ['summarize', 'verify'],
        max_chars: 8000, required: false, choices: rows.length ? [14] : [],
      }],
    })),
    http.get(`${API}/workspaces/7/resources`, () => HttpResponse.json(rows)),
    http.post(`${API}/workspaces/7/resources`, async ({ request }) => {
      const row = { ...await request.json() as object, id: 14 }
      rows.push(row)
      return HttpResponse.json(row)
    }),
  )
  renderApp('/workspaces/7')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'New task' }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Title'), 'Keep this draft')
  await user.click(dialog.getByRole('button', { name: 'Add my own' }))
  await user.selectOptions(await screen.findByLabelText('Source'), 'Catalog')
  const picker = screen.getByLabelText('Select a library item')
  expect(within(picker).getAllByRole('option')).toHaveLength(2)
  await user.selectOptions(picker, 'Literature reviewer · Agent profile')
  expect(screen.getByText(/no independent tools/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Add to workspace' }))
  const selected = await dialog.findByRole('checkbox', { name: /research.quote_check v101/ })
  expect(selected).not.toBeChecked()
  expect(dialog.getByLabelText('Title')).toHaveValue('Keep this draft')
  await user.click(selected)
  expect(selected).toBeChecked()
})
