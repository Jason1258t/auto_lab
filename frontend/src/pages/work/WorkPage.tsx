// A work on its own page: for members, and for anyone when the workspace
// is public and the work is accepted.
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { Research, StudyTools } from '@/widgets/research'
import { useWork, WorkView } from '@/entities/work'
import { errorText } from '@/shared/api'
import { FormError, MissingPage, TopicCover } from '@/shared/ui'

export function WorkPage() {
  const { t } = useTranslation()
  const taskId = Number(useParams().taskId)
  const work = useWork(taskId)
  if (work.data === null) {
    return <MissingPage message={t('work.notFound')} />
  }
  return (
    <section className="mx-auto grid max-w-4xl gap-6">
      {work.isPending && <p className="text-muted-foreground">{t('common.loading')}</p>}
      {work.isError && <FormError error={errorText(work.error)} onRetry={() => void work.refetch()} />}
      {work.data && (
        <>
          <Link to={`/workspaces/${work.data.workspace_id}`} className="text-sm text-muted-foreground hover:text-foreground">
            ← {t('work.backToWorkspace')}
          </Link>
          <header className="grid gap-1">
            <TopicCover title={work.data.title} description={work.data.summary} className="mb-4 h-36 rounded-xl sm:h-52" />
            <h1 className="font-serif text-3xl leading-tight font-semibold sm:text-5xl">{work.data.title}</h1>
            {work.data.summary && <p className="text-muted-foreground">{work.data.summary}</p>}
          </header>
          {work.data.task_status === 'done' && <StudyTools key={'tree' + taskId} source={'work:' + taskId} />}
          {work.data.task_status === 'done' && <Research key={taskId} source={'work:' + taskId} workspaceId={work.data.workspace_id} />}
          <WorkView title={work.data.title} work={work.data} />
        </>
      )}
    </section>
  )
}
