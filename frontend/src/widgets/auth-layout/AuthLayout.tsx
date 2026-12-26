import { BookOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { ThemeToggle } from '@/features/theme-toggle'
import { Brand, Dust } from '@/shared/ui'

import { Desk } from './Desk'

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <main className="grid min-h-svh grid-rows-[auto_1fr] bg-card md:grid-rows-[auto] md:grid-cols-[1fr_clamp(25rem,41%,43rem)]">
      <Desk />
      <section className="relative isolate flex flex-col gap-5 md:gap-8 px-[clamp(1.25rem,4vw,4rem)] py-4 md:py-6 lg:py-10">
        <Dust account />
        <div className="flex items-center justify-between gap-3">
          <Brand />
          <ThemeToggle />
        </div>
        <div className="mx-auto my-auto w-full max-w-[25rem] [&_form]:gap-5 [&_input]:h-12 [&_input]:pl-4 [&_button[type=submit]]:mt-1 [&_button[type=submit]]:h-12 [&_button[type=submit]]:text-base [&_button[type=submit]]:font-bold">
          <h1 className="mb-6 text-[clamp(1.5rem,7vw,1.875rem)] md:mb-8 font-bold tracking-[-0.04em] xl:text-[2rem]">{title}</h1>
          {children}
        </div>
        <Link to="/feed" className="text-link self-center py-2 text-muted-foreground hover:text-primary">
          <BookOpen size={17} /> {t('auth.browse')}
        </Link>
      </section>
    </main>
  )
}
