import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type catalog from './catalog.json'
import { sources } from './sources'

export function CatalogOrigin({ entry }: { entry: (typeof catalog)[number] }) {
  const { t } = useTranslation()
  if (!entry.source) return null
  const source = sources[entry.source]
  return (
    <div className="grid min-w-0 gap-1">
      <a className="text-link wrap-anywhere" target="_blank" rel="noopener noreferrer"
        href={`https://github.com/${source.repo}/blob/${source.sha}/${entry.file}`}>
        {source.repo} · {source.sha.slice(0, 10)} <ExternalLink size={14} />
      </a>
      <span>{[source.package, source.license].filter(Boolean).join(' · ')}</span>
      {source.notice && <details>
        <summary className="cursor-pointer">{t('catalog.notice')}</summary>
        <pre className="mt-2 max-h-36 overflow-auto text-xs whitespace-pre-wrap">{source.notice}</pre>
      </details>}
    </div>
  )
}
