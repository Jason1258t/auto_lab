import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

/** Keep the same explanation for a private item and an unknown id. */
export function MissingPage({ message, to = '/', back }: { message?: string; to?: string; back?: string }) {
  const { t } = useTranslation()
  return (
    <section className="group mx-auto grid max-w-xl justify-items-center gap-4 py-8 text-center sm:py-14">
      <svg viewBox="0 0 360 170" aria-hidden="true" fill="none" stroke="var(--ink)" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" className="w-full max-w-sm">
        <circle cx="184" cy="85" r="80" fill="var(--sky)" stroke="none" />
        <path strokeDasharray="4 6" d="M19 97c35-66 132 51 84 47C68 141 131 93 183 91" />
        <circle cx="19" cy="97" r="5" fill="var(--card)" />
        <circle cx="250" cy="74" r="46" fill="var(--sun)" stroke="none" />
        <path d="M132 45h16m-8-8v16M83 64h10m-5-5v10M286 129h12m-6-6v12M312 65h10m-5-5v10" />
        <g className="motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:translate-x-2 motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-within:translate-x-2">
          <path d="m153 83 126-50-47 107-31-34-21 17 1-28Z" fill="var(--card)" />
          <path d="m181 95 98-62-84 68-15 22Z" fill="var(--ink)" />
          <path d="m195 101 37 39m-21-35 18 18" />
        </g>
      </svg>
      <h1 className="page-title">{t('notFound.title')}</h1>
      {message && <p className="max-w-sm text-muted-foreground">{message}</p>}
      <Link to={to} className="text-link min-h-10">
        <ArrowLeft size={17} /> {back ?? t('notFound.back')}
      </Link>
    </section>
  )
}
