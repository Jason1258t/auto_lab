// Login, signup and the session, through the whole app with a fake backend.
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'

import { API, apiError, ME, server, signedIn, TOKENS } from '@/test/server'
import { renderApp } from '@/test/render'

const WORKSPACE = {
  id: 7,
  name: 'Sky research',
  description: null,
  visibility: 'private',
  owner_id: 1,
  archived_at: null,
  created_at: '2026-10-07T10:00:00Z',
  is_owner: true,
  my_roles: [],
}

const homeAnswers = [
  http.get(`${API}/publications`, () => HttpResponse.json([])),
  http.get(`${API}/workspaces/7/tasks`, () => HttpResponse.json([])),
]

function workspacesAnswer() {
  return http.get(`${API}/workspaces`, () => HttpResponse.json([WORKSPACE]))
}

test('a signed-out user is sent to the login page', async () => {
  renderApp('/workspaces')
  expect(await screen.findByRole('heading', { name: 'Log in to Science Room' })).toBeInTheDocument()
})

test('wrong password shows the error and stays on the page', async () => {
  server.use(
    http.post(`${API}/auth/login`, () => apiError(401, 'invalid_credentials', 'Wrong email or password')),
  )
  renderApp('/login')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'ann@example.com')
  await user.type(screen.getByLabelText('Password'), 'wrong password')
  await user.click(screen.getByRole('button', { name: 'Log in' }))

  expect(await screen.findByText('Wrong email or password.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Log in to Science Room' })).toBeInTheDocument()
})

test('login opens the home page with the access token', async () => {
  server.use(...homeAnswers)
  let authHeader: string | null = null
  server.use(
    http.post(`${API}/auth/login`, () => HttpResponse.json(TOKENS)),
    http.get(`${API}/me`, ({ request }) => {
      authHeader = request.headers.get('authorization')
      return HttpResponse.json(ME)
    }),
    workspacesAnswer(),
  )
  renderApp('/login')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'ann@example.com')
  await user.type(screen.getByLabelText('Password'), 'a long enough password')
  await user.click(screen.getByRole('button', { name: 'Log in' }))

  expect(await screen.findByText('Sky research')).toBeInTheDocument()
  expect(screen.getByText('Ann')).toBeInTheDocument()
  expect(authHeader).toBe('Bearer token-1')
})

test('a returning user stays logged in (silent refresh)', async () => {
  server.use(...signedIn, workspacesAnswer(), ...homeAnswers)
  renderApp('/')
  expect(await screen.findByText('Sky research')).toBeInTheDocument()
})

test('an expired access token is refreshed once and the request is repeated', async () => {
  let refreshes = 0
  let workspaceCalls = 0
  server.use(
    http.post(`${API}/auth/refresh`, () => {
      refreshes += 1
      return HttpResponse.json({ ...TOKENS, access_token: `token-${refreshes}` })
    }),
    http.get(`${API}/me`, () => HttpResponse.json(ME)),
    http.get(`${API}/workspaces`, ({ request }) => {
      workspaceCalls += 1
      // The first token "expired": only the second one is accepted.
      if (request.headers.get('authorization') !== 'Bearer token-2') {
        return apiError(401, 'not_authenticated', 'Please log in')
      }
      return HttpResponse.json([WORKSPACE])
    }),
  )
  renderApp('/workspaces')
  expect(await screen.findByText('Sky research')).toBeInTheDocument()
  expect(refreshes).toBe(2) // start of the app, then once for the 401
  expect(workspaceCalls).toBe(2)
})

test('when the refresh fails too, the user goes back to login', async () => {
  let refreshes = 0
  server.use(
    http.post(`${API}/auth/refresh`, () => {
      refreshes += 1
      return refreshes === 1 ? HttpResponse.json(TOKENS) : apiError(401, 'invalid_refresh_token', 'x')
    }),
    http.get(`${API}/me`, () => HttpResponse.json(ME)),
    http.get(`${API}/workspaces`, () => apiError(401, 'not_authenticated', 'Please log in')),
  )
  renderApp('/workspaces')
  expect(await screen.findByRole('heading', { name: 'Log in to Science Room' })).toBeInTheDocument()
})

test('signup creates the account, logs in and opens the app', async () => {
  server.use(...homeAnswers)
  let signupBody: unknown = null
  server.use(
    http.post(`${API}/auth/signup`, async ({ request }) => {
      signupBody = await request.json()
      return HttpResponse.json({ ...ME, is_admin: undefined }, { status: 201 })
    }),
    http.post(`${API}/auth/login`, () => HttpResponse.json(TOKENS)),
    http.get(`${API}/me`, () => HttpResponse.json(ME)),
    http.get(`${API}/workspaces`, () => HttpResponse.json([])),
  )
  renderApp('/signup')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'ann@example.com')
  await user.type(screen.getByLabelText('Username'), 'ann')
  await user.type(screen.getByLabelText('Name'), 'Ann')
  await user.type(screen.getByLabelText('Password'), 'a long enough password')
  await user.click(screen.getByRole('button', { name: 'Sign up' }))

  expect(await screen.findByText('No workspaces yet. Create the first one.')).toBeInTheDocument()
  expect(signupBody).toEqual({
    email: 'ann@example.com',
    username: 'ann',
    display_name: 'Ann',
    password: 'a long enough password',
  })
})

test('logout ends the session', async () => {
  let loggedOut = false
  server.use(
    ...signedIn,
    workspacesAnswer(),
    http.post(`${API}/auth/logout`, () => {
      loggedOut = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  renderApp('/workspaces')
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /Account settings/ }))
  await user.click(await screen.findByRole('button', { name: 'Log out' }))
  expect(await screen.findByRole('heading', { name: 'Log in to Science Room' })).toBeInTheDocument()
  await waitFor(() => expect(loggedOut).toBe(true))
})

test('a validation error names the wrong fields', async () => {
  server.use(
    http.post(`${API}/auth/signup`, () =>
      HttpResponse.json(
        {
          error: {
            code: 'validation_error',
            message: 'Invalid request',
            details: [{ loc: ['body', 'email'], msg: 'bad domain' }],
          },
        },
        { status: 422 },
      ),
    ),
  )
  renderApp('/signup')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'dev@example.test')
  await user.type(screen.getByLabelText('Username'), 'dev')
  await user.type(screen.getByLabelText('Name'), 'Dev')
  await user.type(screen.getByLabelText('Password'), 'a long enough password')
  await user.click(screen.getByRole('button', { name: 'Sign up' }))
  expect(
    await screen.findByText('Some fields are not filled in correctly. Check: email.'),
  ).toBeInTheDocument()
})

test('after login the app returns to the page that was asked for', async () => {
  server.use(
    http.post(`${API}/auth/login`, () => HttpResponse.json(TOKENS)),
    http.get(`${API}/me`, () => HttpResponse.json(ME)),
    http.get(`${API}/workspaces`, ({ request }) =>
      HttpResponse.json(new URL(request.url).searchParams.get('scope') === 'public' ? [WORKSPACE] : []),
    ),
  )
  renderApp('/?scope=public')
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), 'ann@example.com')
  await user.type(screen.getByLabelText('Password'), 'a long enough password')
  await user.click(screen.getByRole('button', { name: 'Log in' }))
  expect(await screen.findByText('Sky research')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Public', selected: true })).toBeInTheDocument()
})

test('guests can find the feed and check a password without submitting', async () => {
  renderApp('/login')
  const user = userEvent.setup()
  const password = await screen.findByLabelText('Password')
  expect(screen.getByRole('link', { name: 'Browse published work' })).toHaveAttribute('href', '/feed')
  await user.type(password, 'sample')
  await user.click(screen.getByRole('button', { name: 'Show password' }))
  expect(password).toHaveAttribute('type', 'text')
  await user.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(password).toHaveAttribute('type', 'password')
  expect(password).toHaveValue('sample')
})

test('workspace search filters descriptions and can be cleared', async () => {
  server.use(...signedIn, http.get(`${API}/workspaces`, ({ request }) => {
    const term = new URL(request.url).searchParams.get('q')
    const lab = { ...WORKSPACE, id: 8, name: 'Lab', description: 'Rainfall' }
    return HttpResponse.json(term === 'RAIN' ? [lab] : term ? [] : [WORKSPACE, lab])
  }))
  renderApp('/workspaces')
  const user = userEvent.setup()
  const input = await screen.findByRole('searchbox')
  await user.type(input, 'RAIN')
  await waitFor(() => expect(screen.queryByText('Sky research')).toBeNull())
  expect(await screen.findByText('Lab')).toBeInTheDocument()
  await user.type(input, 'y')
  expect(await screen.findByRole('status')).toHaveTextContent('No matching workspaces')
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(input).toHaveFocus()
  expect(input).toHaveValue('')
  expect(screen.getByText('Sky research')).toBeInTheDocument()
})

test('a guest on an unknown route can return home', async () => {
  renderApp('/old-link')
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Back to the start' })).toHaveAttribute('href', '/')
})

test('a failed workspace request can be retried without signing in again', async () => {
  server.use(...signedIn, http.get(`${API}/workspaces`, () => apiError(503, 'unavailable', 'Offline')))
  renderApp('/workspaces')
  const retry = await screen.findByRole('button', { name: 'Try again' })
  server.use(workspacesAnswer())
  await userEvent.setup().click(retry)
  expect(await screen.findByText('Sky research')).toBeInTheDocument()
})

test('profile changes refresh the avatar and global logout requires confirmation', async () => {
  let revoked = false
  server.use(...signedIn, workspacesAnswer(),
    http.patch(API + '/me', async ({ request }) => HttpResponse.json({ ...ME, ...await request.json() as object })),
    http.post(API + '/auth/logout-all', () => {
      revoked = true
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = userEvent.setup()
  renderApp('/workspaces')
  await user.click(await screen.findByRole('button', { name: 'Account settings for Ann' }))
  expect(screen.getByRole('link', { name: 'My API gateways' })).toHaveAttribute('href', '/library?tab=gateways')
  await user.type(screen.getByLabelText('Display name'), ' Lee')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await user.click(await screen.findByRole('button', { name: 'Account settings for Ann Lee' }))
  await user.click(screen.getByRole('button', { name: 'Sign out everywhere' }))
  expect(revoked).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Sign out on all devices' }))
  await screen.findByRole('heading', { name: 'Log in to Science Room' })
  expect(revoked).toBe(true)
})
