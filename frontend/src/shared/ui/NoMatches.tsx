import { RotateCcw, SearchX } from 'lucide-react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'

export function NoMatches({ message, search, reset }: {
  message: string
  search: RefObject<HTMLInputElement | null>
  reset: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 py-4 text-sm">
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <SearchX size={20} aria-hidden="true" className="shrink-0" />
        {message}
      </p>
      <button type="button" className="text-link min-h-10" onClick={() => {
        reset()
        search.current?.focus()
      }}>
        <RotateCcw size={15} aria-hidden="true" />{t('common.reset')}
      </button>
    </div>
  )
}
