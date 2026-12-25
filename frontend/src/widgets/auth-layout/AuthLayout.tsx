import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { ThemeToggle } from '@/features/theme-toggle'

function Book() {
  return (
    <svg aria-hidden="true" viewBox="0 0 360 224" className="hidden w-full max-w-sm text-primary md:block">
      <circle cx="180" cy="106" r="87" fill="currentColor" />
      <g fill="none" stroke="var(--background)" strokeWidth="1.5">
        {Array.from({ length: 19 }, (_, i) => (
          <path key={i} d="M180 31v42" transform={`rotate(${i * 10 - 90} 180 106)`} />
        ))}
      </g>
      <g stroke="var(--foreground)" strokeWidth="2" strokeLinejoin="round">
        <path fill="var(--foreground)" d="M26 112l140 12h28l140-12 17 81-153 10q-18 17-36 0L9 193Z" />
        {[1, -1].map((side) => (
          <g key={side} transform={`translate(180 0) scale(${side} 1)`}>
            {[20, 10, 0].map((n) => (
              <path key={n} fill="var(--card)" transform={`translate(0 ${n})`}
                d="M0 121Q50 81 129 84L153 164Q59 157 0 182Z" />
            ))}
            {[0, 1, 2, 3, 4].map((n) => (
              <path key={n} fill="none" transform={`translate(0 ${n * 10})`}
                d="M16 125Q62 102 112 102" />
            ))}
          </g>
        ))}
      </g>
      <path fill="currentColor" d="M257 126l17-2 17 68-11-6-7 9Z" />
    </svg>
  )
}

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <main className="relative grid min-h-svh place-items-center px-5 py-16">
      <div className="absolute top-3 right-4"><ThemeToggle /></div>
      <div className="grid w-full max-w-md items-center gap-7 md:max-w-4xl md:grid-cols-2 md:gap-16">
        <div className="flex flex-col items-center text-center">
          <Book />
          <h1 className="font-heading text-5xl font-semibold tracking-tight">{t('app.name')}</h1>
          <p className="mt-2 text-muted-foreground">{t('app.tagline')}</p>
          <Link to="/feed" className="mt-4 inline-flex items-center gap-2 font-medium text-primary hover:underline">
            {t('auth.browse')} <ArrowRight size={17} />
          </Link>
        </div>
        <section className="rounded-2xl border bg-card p-6 shadow-sm sm:p-9 [&_input]:h-11 [&_button[type=submit]]:h-11">
          <h2 className="mb-6 font-heading text-2xl font-semibold">{title}</h2>
          {children}
        </section>
      </div>
    </main>
  )
}
