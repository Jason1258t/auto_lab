import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { renderApp } from '@/test/render'
import { API, server, signedIn } from '@/test/server'

test('a private key, model selection and workspace access are separate actions', async () => {
  const endpoint = { name: 'Sybil', adapter: 'openai_compatible', base_url: 'https://api.hub.sybil.com/v1', discover: true }
  let created = false
  let linked = false
  let model = false
  server.use(
    ...signedIn,
    http.get(API + '/gateways/endpoints', () => HttpResponse.json([endpoint])),
    http.get(API + '/gateways', () => HttpResponse.json(created ? [{
      ...endpoint, id: 8, name: 'Writing', has_key: true, models: model ? ['example/chat'] : [], workspace_ids: linked ? [7] : [],
    }] : [])),
    http.get(API + '/workspaces', () => HttpResponse.json([
      { id: 7, name: 'Lab', archived_at: null, my_roles: ['member', 'editor'] },
      { id: 9, name: 'Reader only', archived_at: null, my_roles: ['member'] },
    ])),
    http.post(API + '/gateways', async ({ request }) => {
      expect(await request.json()).toEqual({ name: 'Writing', endpoint: 'Sybil', api_key: 'test-key' })
      created = true
      return HttpResponse.json(8, { status: 201 })
    }),
    http.get(API + '/gateways/catalog', () => HttpResponse.json([{ name: 'example/chat', context_length: 4096 }])),
    http.post(API + '/gateways/8/models', async ({ request }) => {
      expect(await request.json()).toEqual({ name: 'example/chat', context_length: 4096 })
      model = true
      return HttpResponse.json(42, { status: 201 })
    }),
    http.put(API + '/gateways/8/workspaces/7', () => {
      linked = true
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete(API + '/gateways/8/workspaces/7', () => {
      linked = false
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp('/library?tab=gateways')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Gateway name'), 'Writing')
  const field = screen.getByLabelText('API key')
  expect(field).toHaveAttribute('type', 'password')
  await user.type(field, 'test-key')
  await user.click(screen.getByText('Save gateway'))
  const card = within(await screen.findByRole('article'))
  expect(field).toHaveValue('')
  await user.click(card.getByText('Load provider catalog'))
  await user.selectOptions(await card.findByLabelText('Provider models'), 'example/chat')
  expect(card.getByLabelText('Context tokens')).toHaveValue(4096)
  await user.click(card.getByText('Add model'))
  expect(await card.findByRole('listitem')).toHaveTextContent('example/chat')
  expect(linked).toBe(false)
  expect(card.queryByText('Reader only')).toBeNull()
  await user.selectOptions(card.getByLabelText('Workspace'), '7')
  await user.click(card.getByText('Connect'))
  await user.click(await card.findByText('Disconnect'))
  await card.findByRole('option', { name: 'Lab' })
  expect(linked).toBe(false)
})

test('key storage must be configured before the app asks for a key', async () => {
  server.use(...signedIn,
    http.get(API + '/gateways/storage', () => HttpResponse.json({ configured: false, secure_origin: true })),
    http.get(API + '/gateways', () => HttpResponse.json([])),
    http.get(API + '/gateways/endpoints', () => HttpResponse.json([])),
  )
  renderApp('/library?tab=gateways')
  expect(await screen.findByText(/Key storage is not configured/)).toBeVisible()
  expect(document.querySelector('input[type=password]')).toBeNull()
})
