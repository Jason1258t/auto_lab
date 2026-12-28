import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useSearchParams } from 'react-router'

import { HomePage } from '@/pages/home'
import { LoginPage } from '@/pages/login'
import { NotFoundPage } from '@/pages/not-found'
import { SignupPage } from '@/pages/signup'
import { WorkspacesPage } from '@/pages/workspaces'

import { AppLayout, RequireAuth, WaitForSession } from '../layouts/AppLayout'

const ComparePage = lazy(() => import('@/pages/compare').then(m => ({ default: m.ComparePage })))
const AdminPage = lazy(() => import('@/pages/admin').then((m) => ({ default: m.AdminPage })))
const LibraryPage = lazy(() => import('@/pages/library').then((m) => ({ default: m.LibraryPage })))
const TaskPage = lazy(() => import('@/pages/task').then((m) => ({ default: m.TaskPage })))
const WorkspacePage = lazy(() => import('@/pages/workspace').then((m) => ({ default: m.WorkspacePage })))
const WorkPage = lazy(() => import('@/pages/work').then((m) => ({ default: m.WorkPage })))
const FeedPage = lazy(() => import('@/pages/feed').then((m) => ({ default: m.FeedPage })))
const PublisherPage = lazy(() => import('@/pages/publisher').then((m) => ({ default: m.PublisherPage })))
const PublicationPage = lazy(() => import('@/pages/publication').then((m) => ({ default: m.PublicationPage })))

function StartPage() {
  const [params] = useSearchParams()
  return params.has('scope') ? <Navigate replace to={'/workspaces?' + params} /> : <HomePage />
}

export function AppRoutes() {
  return (
    <Suspense fallback={<progress />}><Routes>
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
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/publications/:publicationId" element={<PublicationPage />} />
        <Route path="/publishers/:publisherId" element={<PublisherPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes></Suspense>
  )
}
