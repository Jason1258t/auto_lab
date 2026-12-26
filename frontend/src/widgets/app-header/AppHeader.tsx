import { BookOpen, FlaskConical, House, Library, LogOut, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'

import { useSession } from '@/entities/session'
import { ThemeToggle } from '@/features/theme-toggle'
import { Brand, Button, buttonVariants } from '@/shared/ui'

export function AppHeader() {
  const { t } = useTranslation()
  const { me, logout } = useSession()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const items = [
    { name: 'home', path: '/', icon: House, active: pathname === '/' },
    { name: 'feed', path: '/feed', icon: BookOpen, active: /^\/(feed|publications|publishers)/.test(pathname) },
    ...(!me ? [{ name: 'labs', path: '/labs', icon: FlaskConical, active: /^\/(labs|works)/.test(pathname) }] : []),
    ...(me
      ? [
          {
            name: 'workspaces',
            path: '/workspaces',
            icon: FlaskConical,
            active: /^\/(workspaces|tasks|works)/.test(pathname),
          },
          { name: 'library', path: '/library', icon: Library, active: pathname === '/library' },
        ]
      : []),
    ...(me?.is_admin ? [{ name: 'admin', path: '/admin', icon: Settings2, active: pathname === '/admin' }] : []),
  ]
  return (
    <header className="border-b bg-card">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-card focus:p-3">
        {t('nav.skip')}
      </a>
      <div className="shell flex flex-wrap items-center justify-between gap-x-2 py-3 sm:gap-x-4 lg:py-0">
        <Brand />
        <nav className="order-last mt-2 -mb-3 flex w-full flex-wrap gap-x-3 max-sm:justify-between max-sm:gap-x-1 lg:order-none lg:my-0 lg:w-auto lg:gap-x-6">
          {items.map(({ name, path, icon: Icon, active }) => (
            <Link
              key={path}
              to={path}
              aria-current={active ? 'page' : undefined}
              className="inline-flex items-center gap-2 border-b-2 border-transparent py-3 text-xs font-semibold sm:text-sm text-muted-foreground transition-colors hover:text-primary aria-[current=page]:border-primary aria-[current=page]:text-primary lg:py-6"
            >
              <Icon className="hidden size-[17px] sm:block" />
              {t('nav.' + name)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <ThemeToggle />
          {me ? (
            <>
              <span className="flex items-center gap-2 sm:border-l sm:pl-4">
                <span aria-hidden="true" className="tone grid size-8 place-items-center rounded-full font-bold">
                  {me.display_name.slice(0, 1)}
                </span>
                <span className="hidden max-w-28 truncate text-sm font-semibold sm:block">{me.display_name}</span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                title={t('nav.logout')}
                aria-label={t('nav.logout')}
                onClick={async () => {
                  await logout()
                  void navigate('/login')
                }}
              >
                <LogOut />
              </Button>
            </>
          ) : (
            <Link to="/login" state={{ from: pathname + search }} className={buttonVariants({ variant: 'outline' })}>
              {t('auth.login')}
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
