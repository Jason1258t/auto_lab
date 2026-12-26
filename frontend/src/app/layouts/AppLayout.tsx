import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router'

import { useSession } from '@/entities/session'
import { Dust } from '@/shared/ui'
import { AppHeader } from '@/widgets/app-header'

/** Pages behind login. Waits for the silent refresh before deciding. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { status } = useSession()
  const location = useLocation()
  if (status === 'loading') return <p className="p-8 text-muted-foreground">{t('common.loading')}</p>
  if (status === 'signed_out') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return children
}

/** Pages anyone may open (public workspaces and works). Waits for the
 *  silent refresh, so a logged-in user still gets their own view. */
export function WaitForSession({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { status } = useSession()
  if (status === 'loading') return <p className="p-8 text-muted-foreground">{t('common.loading')}</p>
  return children
}

export function AppLayout() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [pathname])
  return (
    <div className="relative isolate min-h-svh bg-background">
      <Dust key={pathname} />
      <AppHeader />
      <main id="main" tabIndex={-1} className="shell pt-6 pb-16 outline-none sm:pt-9">
        <Outlet />
      </main>
    </div>
  )
}
