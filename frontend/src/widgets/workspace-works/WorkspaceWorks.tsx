// The works of a workspace. Members see all; visitors of a public
// workspace see only accepted ones (the backend filters).
import { useTranslation } from 'react-i18next'

import { useWorks, WorkList } from '@/entities/work'
import type { Workspace } from '@/entities/workspace'
import { errorText } from '@/shared/api'
import { FormError, LoadMore } from '@/shared/ui'

export function WorkspaceWorks({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const works = useWorks(workspace.id)
  return (
    <section className="grid gap-4">
      <h2 className="section-title">{t('work.title')}</h2>
      {works.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {works.isError && <FormError error={errorText(works.error)} onRetry={() => void works.refetch()} />}
      {works.data && <WorkList works={works.data} />}
      <LoadMore list={works} />
    </section>
  )
}
