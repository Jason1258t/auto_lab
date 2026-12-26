import { Search, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Input } from './input'

export function Brand() {
  const { t } = useTranslation()
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 text-2xl font-extrabold tracking-[-0.05em]">
      <img alt="" width="36" height="36" src="/favicon.svg" />
      {t('app.name')}
    </Link>
  )
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: string | null
  children?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="grid gap-2">
        <h1 className="page-title">{title}</h1>
        {description && <p className="max-w-2xl text-muted-foreground">{description}</p>}
      </div>
      {children}
    </header>
  )
}

export function SearchBox({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return (
    <div className="relative min-w-0 flex-1 basis-52">
      <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        className="pl-9"
        onChange={(e) => change(e.target.value)}
      />
    </div>
  )
}

export function EmptyState({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-xl border border-dashed border-input p-7 text-center text-sm text-muted-foreground">
      <Icon aria-hidden="true" size={27} strokeWidth={1.6} />
      <div className="max-w-md">{children}</div>
    </div>
  )
}
