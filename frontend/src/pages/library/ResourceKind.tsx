import { Bot, BookMarked, FileCode2, Network, ScanSearch, WandSparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { components } from '@/shared/api'

type Kind = components['schemas']['ItemOut']['kind']
const icons = {
  skill: WandSparkles,
  agent: Bot,
  context: BookMarked,
  pipeline: FileCode2,
  mcp_search: ScanSearch,
  mcp_context: Network,
}
const kinds = Object.keys(icons) as Kind[]

export function ResourceKind({ kind, version }: { kind: Kind; version?: number }) {
  const { t } = useTranslation()
  const Icon = icons[kind]
  return (
    <span
      className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"
      title={t('library.guides.' + kind)}
    >
      <span className="tone glyph" data-tone={kinds.indexOf(kind)}>
        <Icon size={20} />
      </span>
      {t('library.' + kind)}
      {version && (
        <span className="ml-auto rounded-md bg-muted px-2 py-1 text-xs">{t('library.versionShort', { version })}</span>
      )}
    </span>
  )
}
