import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { GitFork } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { useSession } from '@/entities/session'
import { WorkView } from '@/entities/work'
import { workspaceKeys, workspaceRights, type Workspace } from '@/entities/workspace'
import { CreateTaskButton } from '@/features/task-form'
import { AddResourceButton } from '@/features/workspace-resources'
import { api, call, errorText, type components } from '@/shared/api'
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
  FormError, FormField,
} from '@/shared/ui'

import { MethodCard } from './Research'
import { sourcePath } from './source'

type ForkTarget = { workspace: Workspace; article?: never } | { workspace?: never; article: { id: number; title: string } }

export function ForkButton({ workspace, article }: ForkTarget) {
  const { t } = useTranslation()
  const { me } = useSession()
  const cache = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = useState(() => t(article ? 'fork.articleName' : 'fork.name', { name: article ? article.title : workspace.name }).slice(0, 200))
  const [open, setOpen] = useState(false)
  const [install, setInstall] = useState(false)
  const fork = useMutation({
    mutationFn: () => article ? call(api.POST('/api/v1/publications/{publication_id}/fork', {
      params: { path: { publication_id: article.id } }, body: { name: name.trim() },
    })) : call(api.POST('/api/v1/workspaces/{workspace_id}/fork', {
      params: { path: { workspace_id: workspace.id } }, body: { name: name.trim(), install_text: install },
    })),
    onSuccess: copy => {
      cache.setQueryData(workspaceKeys.detail(copy.id), copy)
      void cache.invalidateQueries({ queryKey: workspaceKeys.all })
      setOpen(false)
      void navigate('/workspaces/' + copy.id + '?tab=snapshot')
    },
  })
  if (!me) return <Link className="text-link" to="/login" state={{ from: article ? '/publications/' + article.id : '/workspaces/' + workspace.id }}>{t(article ? 'fork.articleLogin' : 'fork.login')}</Link>
  return <Dialog open={open} onOpenChange={next => { if (!fork.isPending) setOpen(next) }}>
    <DialogTrigger render={<Button variant="outline"><GitFork />{t(article ? 'fork.build' : 'fork.action')}</Button>} />
    <DialogContent>
      <form className="grid gap-4" onSubmit={event => {
        event.preventDefault()
        if (name.trim() && !fork.isPending) fork.mutate()
      }}>
        <DialogHeader>
          <DialogTitle>{t('fork.title')}</DialogTitle>
          <DialogDescription>{t(article ? 'fork.articleDescription' : 'fork.description')}</DialogDescription>
        </DialogHeader>
        <p className="rounded-lg bg-sky p-3 text-sm">{t(article ? 'fork.onlyResult' : 'fork.excluded')}</p>
        {!article && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={install} onChange={e => setInstall(e.target.checked)} />
          {t('fork.install')}
        </label>}
        <FormField id="fork-name" label={t('workspace.name')} value={name} onChange={setName} maxLength={200} />
        {fork.isError && <FormError error={errorText(fork.error)} />}
        <DialogFooter>
          <Button type="submit" disabled={!name.trim() || fork.isPending}>{t(fork.isPending ? 'fork.busy' : 'fork.save')}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

type Article = components['schemas']['SavedArticle']

function Report({ item, title }: { item: Pick<Article, 'text' | 'sources'>; title: string }) {
  return <WorkView title={title} forReview={false} work={{
    text: item.text,
    sources: item.sources.map((s, id) => ({ ...s, id, quotes: s.quotes.map((q, id) => ({ ...q, id })) })),
  }} />
}

function ArticleSnapshot({ item, workspace }: { item: Article; workspace: Workspace }) {
  const { t } = useTranslation()
  return <div className="grid min-w-0 gap-4 wrap-anywhere">
    <h2 className="section-title">{item.title}</h2>
    <Link className="text-link" to={'/publications/' + item.id}>{item.publisher} · {t('fork.viewArticle')}</Link>
    {item.description && <p>{item.description}</p>}
    <p className="text-sm text-muted-foreground">{t('fork.onlyResult')}</p>
    {workspaceRights(workspace).editTasks && <div>
      <CreateTaskButton workspace={workspace} article={item}
        addResource={(pipelineId, onAdded, version) =>
          <AddResourceButton workspace={workspace} pipelineId={pipelineId} version={version} onAdded={onAdded} />} />
    </div>}
    <Report item={item} title={item.title} />
  </div>
}

function Saved({ item, workspace }: { item: components['schemas']['SavedWork']; workspace: Workspace }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return <details className="min-w-0 border-t pt-4" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold wrap-anywhere">{item.method.title}</summary>
    {open && <div className="mt-4 grid min-w-0 gap-4">
      {item.summary && <p>{item.summary}</p>}
      <Link className="text-link" to={sourcePath(item.method.origin.source)}>{t('fork.original')}</Link>
      <MethodCard method={item.method} workspace={workspace} />
      <Report item={item} title={item.method.title} />
    </div>}
  </details>
}

export function ForkSnapshot({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const snapshot = useQuery({
    queryKey: [...workspaceKeys.detail(workspace.id), 'snapshot'], staleTime: 0, retry: false,
    queryFn: () => call(api.GET('/api/v1/workspaces/{workspace_id}/snapshot', {
      params: { path: { workspace_id: workspace.id } },
    })),
  })
  return <section className="panel grid min-w-0 gap-4 p-4 sm:p-6">
    {snapshot.isPending && <p>{t('common.loading')}</p>}
    {snapshot.isError && <FormError error={errorText(snapshot.error)} onRetry={() => void snapshot.refetch()} />}
    {snapshot.data === null && <p>{t('fork.removed')}</p>}
    {snapshot.data?.article && <ArticleSnapshot item={snapshot.data.article} workspace={workspace} />}
    {snapshot.data && !snapshot.data.article && <>
      <h2 className="section-title">{t('fork.saved', { name: snapshot.data.name })}</h2>
      <p className="text-sm text-muted-foreground">{t('fork.help')}</p>
      {!snapshot.data.works.length && <p>{t('fork.empty')}</p>}
      {snapshot.data.works.map(item => <Saved key={item.method.origin.source} item={item} workspace={workspace} />)}
    </>}
  </section>
}
