import { useQuery } from '@tanstack/react-query'
import { BookOpen, ChevronDown, ChevronRight, Files, GitCompare, GitFork, Network, Newspaper } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { useSession } from '@/entities/session'
import { api, call, errorText, type components } from '@/shared/api'
import { formatDate } from '@/shared/lib/format'
import { Button, buttonVariants, FormError } from '@/shared/ui'

import { comparePath, sourcePath } from './source'

type Node = components['schemas']['Branch']
type Tree = components['schemas']['Tree']

function Branch({ node, tree, level }: { node: Node; tree: Tree; level: number }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(true)
  const children = tree.nodes.filter(item => item.parent === node.ref)
  const here = tree.focus === node.ref
  const kind = node.ref.split(':')[0]
  const Icon = kind === 'workspace' ? Files : kind === 'publication' ? Newspaper : BookOpen
  const pair = node.parent && kind !== 'workspace'
  return <li className="relative min-w-0 pt-3">
    {level > 0 && <span aria-hidden className="absolute top-9 right-full h-px w-3 bg-border sm:w-5" />}
    <div className={'grid min-w-0 gap-2 rounded-lg border p-3 ' + (here ? 'border-primary bg-sky' : 'bg-card')}>
      <div className="flex items-start gap-2">
        {children.length ? <Button size="icon-sm" variant="outline" aria-expanded={expanded}
          aria-label={t(expanded ? 'tree.hide' : 'tree.expand', { name: node.title })} onClick={() => setExpanded(!expanded)}>
          {expanded ? <ChevronDown /> : <ChevronRight />}
        </Button> : <Icon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />}
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted-foreground">
            <span>{t('tree.' + (node.relation ?? kind))}</span>
            {here && <span className="font-bold text-primary">{t('tree.current')}</span>}
            {node.archived && <span>{t('workspaces.archived')}</span>}
          </div>
          <Link className="font-semibold wrap-anywhere hover:text-primary hover:underline"
            to={sourcePath(node.ref)} aria-current={here ? 'page' : undefined}>{node.title}</Link>
          <span className="text-xs text-muted-foreground wrap-anywhere">
            {[node.publisher, formatDate(node.date), node.ref].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>
      {pair && node.parent && <Link className="text-link w-fit text-sm" to={comparePath(node.parent, node.ref)}>
        <GitCompare size={15} />{t('tree.compareParent')}
      </Link>}
    </div>
    {expanded && !!children.length && <ul className={level < 6
      ? 'ml-2 border-l pl-3 sm:ml-4 sm:pl-5' : 'border-l pl-2'}>
      {children.map(child => <Branch key={child.ref} node={child} tree={tree} level={level + 1} />)}
    </ul>}
  </li>
}

function Family({ source }: { source: string }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const query = useQuery({
    queryKey: ['lineage', source, me?.id], staleTime: 0, gcTime: 0, retry: false,
    queryFn: () => call(api.GET('/api/v1/lineage/{source}', { params: { path: { source } } })),
  })
  if (query.isPending) return <p role="status">{t('common.loading')}</p>
  if (query.isError) return <FormError error={errorText(query.error)} onRetry={() => void query.refetch()} />
  const tree = query.data
  return <div className="panel min-w-0 p-4 sm:p-5">
    <h2 className="flex items-center gap-2 font-semibold"><GitFork size={18} />{t('tree.title')}</h2>
    <p className="mt-1 text-sm text-muted-foreground">{t(tree.nodes.length === 1 ? 'tree.empty' : 'tree.note')}</p>
    <ul>{tree.nodes.filter(n => !n.parent).map(n => <Branch key={n.ref} node={n} level={0} tree={tree} />)}</ul>
    {tree.truncated && <p className="mt-3 text-sm">{t('tree.limit')}</p>}
  </div>
}

export function StudyTools({ source, original }: { source: string; original?: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const id = useId()
  return <div className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center gap-2">
      {original && <Link className={buttonVariants({ size: 'sm' })} to={comparePath(original, source)}>
        <GitCompare />{t(original.startsWith('snapshot:') ? 'tree.saved' : 'tree.original')}
      </Link>}
      {!source.startsWith('workspace:') && <Link className={buttonVariants({ variant: 'outline', size: 'sm' })}
        to={comparePath(source)}><GitCompare />{t('tree.compare')}</Link>}
      <Button variant="outline" size="sm" onClick={() => setOpen(!open)} aria-controls={id} aria-expanded={open}>
        <Network />{t('tree.title')}
      </Button>
    </div>
    <div id={id} hidden={!open}>{open && <Family source={source} />}</div>
  </div>
}
