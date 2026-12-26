import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { ThemeToggle } from '@/features/theme-toggle'
import { Brand, Landscape } from '@/shared/ui'

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <main className="shell grid min-h-svh content-center gap-6 py-6">
      <div className="flex items-center justify-between">
        <Brand />
        <ThemeToggle />
      </div>
      <div className="panel grid overflow-hidden md:grid-cols-2">
        <div className="relative isolate flex flex-col items-start gap-4 bg-sky p-6 sm:p-10 md:pb-72">
          <h1 className="max-w-sm text-3xl leading-tight font-bold tracking-tight sm:text-4xl">{t('home.title')}</h1>
          <p className="hidden max-w-md md:block">{t('home.description')}</p>
          <Link to="/feed" className="text-link">
            {t('auth.browse')} <ArrowRight size={17} />
          </Link>
          <Landscape className="absolute inset-x-0 bottom-0 -z-10 hidden w-full md:block" />
        </div>
        <section className="mx-auto w-full max-w-md self-center px-5 py-10 sm:px-10 [&_input]:h-11 [&_button[type=submit]]:h-11">
          <h2 className="mb-6 text-2xl font-bold">{title}</h2>
          {children}
        </section>
      </div>
    </main>
  )
}
