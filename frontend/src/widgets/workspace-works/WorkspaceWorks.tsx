// The works of a workspace. Members see all; visitors of a public
// workspace see only accepted ones (the backend filters).
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useWorks, WorkList } from '@/entities/work'
import type { Workspace } from '@/entities/workspace'
import { errorText } from '@/shared/api'
import { useSearchTerm } from '@/shared/lib/useSearchTerm'
import { FormError, LoadMore, NoMatches, SearchBox } from '@/shared/ui'

export function WorkspaceWorks({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const q = useSearchTerm(query)
  const works = useWorks(workspace.id, q)
  return (
    <section className="grid gap-4">
      <h2 className="section-title">{t('work.title')}</h2>
      <div className="flex">
        <SearchBox ref={search} label={t('work.search')} value={query} change={(v) => setQuery(v.slice(0, 200))} />
      </div>
      {works.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {works.isError && <FormError error={errorText(works.error)} onRetry={() => void works.refetch()} />}
      {works.data && (q && !works.data.length
        ? <NoMatches message={t('work.noMatch')} search={search} reset={() => setQuery('')} />
        : <WorkList works={works.data} />)}
      <LoadMore list={works} />
    </section>
  )
}
