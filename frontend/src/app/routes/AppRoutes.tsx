import { Navigate, Route, Routes, useSearchParams } from 'react-router'

import { AdminPage } from '@/pages/admin'
import { FeedPage } from '@/pages/feed'
import { HomePage } from '@/pages/home'
import { LibraryPage } from '@/pages/library'
import { LoginPage } from '@/pages/login'
import { NotFoundPage } from '@/pages/not-found'
import { PublicationPage } from '@/pages/publication'
import { PublisherPage } from '@/pages/publisher'
import { SignupPage } from '@/pages/signup'
import { TaskPage } from '@/pages/task'
import { WorkPage } from '@/pages/work'
import { WorkspacePage } from '@/pages/workspace'
import { WorkspacesPage } from '@/pages/workspaces'

import { AppLayout, RequireAuth, WaitForSession } from '../layouts/AppLayout'

function StartPage() {
  const [params] = useSearchParams()
  return params.has('scope') ? <Navigate replace to={'/workspaces?' + params} /> : <HomePage />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/workspaces" element={<WorkspacesPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/tasks/:taskId" element={<TaskPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Route>
      {/* Also without login: public workspaces, accepted works, the feed. */}
      <Route
        element={
          <WaitForSession>
            <AppLayout />
          </WaitForSession>
        }
      >
        <Route index element={<StartPage />} />
        <Route path="/labs" element={<WorkspacesPage publicOnly />} />
        <Route path="/workspaces/:workspaceId" element={<WorkspacePage />} />
        <Route path="/works/:taskId" element={<WorkPage />} />
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/publications/:publicationId" element={<PublicationPage />} />
        <Route path="/publishers/:publisherId" element={<PublisherPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
