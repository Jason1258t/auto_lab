import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router'

import { useSession } from '@/entities/session'
import { ThemeToggle } from '@/features/theme-toggle'
import { Button, buttonVariants } from '@/shared/ui'

const navStyle = 'text-sm text-muted-foreground hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary'

export function AppHeader() {
  const { t } = useTranslation()
  const { me, logout } = useSession()
  const location = useLocation()
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
        <Link to="/" className="mr-auto font-heading text-2xl font-semibold">
          {t('app.name')}
        </Link>
        <nav className="order-last flex w-full flex-wrap gap-5 sm:order-none sm:w-auto sm:flex-1 sm:pl-4">
          {me && (
            <NavLink to="/" className={navStyle}>
              {t('nav.workspaces')}
            </NavLink>
          )}
          {me && <NavLink to="/library" className={navStyle}>{t('nav.library')}</NavLink>}
          <NavLink to="/feed" className={navStyle}>
            {t('nav.feed')}
          </NavLink>
          {me?.is_admin && (
            <NavLink to="/admin" className={navStyle}>
              {t('nav.admin')}
            </NavLink>
          )}
        </nav>
        {me && <span className="hidden max-w-28 truncate min-[440px]:inline text-sm text-muted-foreground">{me.display_name}</span>}
        <ThemeToggle />
        {me ? (
          <Button variant="outline" size="sm" onClick={() => void logout()}>
            {t('nav.logout')}
          </Button>
        ) : (
          <Link to="/login" state={{ from: location.pathname }} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('auth.login')}
          </Link>
        )}
      </div>
    </header>
  )
}
