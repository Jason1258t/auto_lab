import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowLeftRight, GitCompare, Minus, Plus } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { usePublications } from '@/entities/publication'
import { useSession } from '@/entities/session'
import { api, call, errorText, type components } from '@/shared/api'
import { CopyButton, FormError, LoadMore, MissingPage, SearchBox, Tabs, TabsContent, TabsList, TabsTrigger, buttonVariants } from '@/shared/ui'
import { comparePath, sourcePath } from '@/widgets/research'

type Report = components['schemas']['Comparison']
type Metrics = Report['left']
const reference = /^(work|publication|snapshot):[1-9]\d{0,17}$/

function path(ref: string) {
  return ref.startsWith('snapshot:') ? '/tasks/' + ref.split(':')[1] : sourcePath(ref)
}

function parseLink(value: string) {
  if (reference.test(value)) return value
  try {
    const url = new URL(value, window.location.origin)
    const match = /^\/(works|publications|tasks)\/([1-9]\d{0,17})\/?$/.exec(url.pathname)
    if (url.origin === window.location.origin && match) {
      return (match[1] === 'publications' ? 'publication:' : 'work:') + match[2]
    }
  } catch { return undefined }
}

function Picker({ left }: { left: string }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const candidate = parseLink(query.trim())
  const list = usePublications(null, useDeferredValue(candidate ? '' : query.trim()))
  const rows = list.data?.filter(p => 'publication:' + p.id !== left)
  return <section className="panel grid min-w-0 gap-4 p-4 sm:p-6">
    <h2 className="section-title">{t('compare.pick')}</h2>
    <p className="text-sm text-muted-foreground">{t('compare.pickHint', { ref: left })}</p>
    <div className="flex">
      <SearchBox label={t('compare.find')} value={query} change={setQuery} />
    </div>
    {candidate ? candidate === left ? <p>{t('errors.same_result')}</p>
      : <Link className={buttonVariants({ className: 'w-fit' })} to={comparePath(left, candidate)}>
        <GitCompare />{t('compare.link', { ref: candidate })}</Link> : <>
      {list.isPending && <p role="status">{t('common.loading')}</p>}
      {list.isError && <FormError error={errorText(list.error)} onRetry={() => void list.refetch()} />}
      {rows && !rows.length && !list.hasNextPage && <p>{t('compare.empty')}</p>}
      <ul className="divide-y">
        {rows?.map(item => <li key={item.id}>
          <Link className="flex items-center justify-between gap-4 py-4 hover:text-primary" to={comparePath(left, 'publication:' + item.id)}>
            <span className="grid gap-1 wrap-anywhere"><strong>{item.title}</strong>
              <span className="text-sm text-muted-foreground">{item.publisher.name}</span></span>
            <GitCompare aria-hidden size={18} className="shrink-0" />
          </Link>
        </li>)}
      </ul>
      <LoadMore list={list} />
    </>}
  </section>
}

function Statistics({ report }: { report: Report }) {
  const { t } = useTranslation()
  const { left, right } = report
  const rows: [string, (m: Metrics) => number | null][] = [
    ['claims', m => m.claims], ['quotes', m => m.quotes], ['sources', m => m.sources],
    ['flags', m => m.unsourced], ['rating', m => m.rating], ['votes', m => m.publisher ? m.votes : null],
    ['input', m => m.usage?.input_tokens ?? null], ['output', m => m.usage?.output_tokens ?? null],
    ['cost', m => m.usage?.estimated_cost == null ? null : Number(m.usage.estimated_cost)],
  ]
  const format = (n: number | null) => n == null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: 10 })
  return <section className="panel grid min-w-0 gap-4 p-3 sm:p-5">
    <h2 className="text-base font-semibold">{t('compare.metrics')}</h2>
    <table className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
      <thead><tr className="text-muted-foreground">
        <th scope="col" className="w-[36%] text-left">{t('compare.indicator')}</th>
        <th scope="col">{t('compare.left')}</th><th scope="col">{t('compare.right')}</th><th scope="col">{t('compare.delta')}</th>
      </tr></thead>
      <tbody>{rows.map(([key, read]) => {
        const a = read(left), b = read(right)
        const delta = a !== null && b !== null ? b - a : null
        return <tr key={key} className="border-t wrap-anywhere">
          <th scope="row" className="py-2 pr-2 text-left font-medium">{t('compare.' + key)}</th>
          <td>{format(a)}</td><td>{format(b)}</td>
          <td className={delta ? 'font-bold' : 'text-muted-foreground'}>{delta !== null && delta > 0 ? '+' : ''}{format(delta)}</td>
        </tr>
      })}</tbody>
    </table>
    <p className="text-sm leading-relaxed text-muted-foreground">{t('compare.estimate')}</p>
  </section>
}

function Side({ side, data }: { side: 'left' | 'right'; data: Metrics }) {
  const { t } = useTranslation()
  return <div className={'grid min-w-0 content-start gap-1 rounded-xl border p-4 ' + (side === 'right' ? 'bg-sky' : 'bg-card')}>
    <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t('compare.' + side)} · {data.ref}</span>
    <Link className="font-serif text-xl font-semibold wrap-anywhere hover:text-primary hover:underline" to={path(data.ref)}>{data.title}</Link>
    {data.publisher && <span className="text-sm text-muted-foreground wrap-anywhere">{data.publisher}</span>}
  </div>
}

function EvidenceSide({ report, added }: { report: Report; added: boolean }) {
  const { t } = useTranslation()
  const items = added ? report.added : report.removed
  const claims = added ? report.added_claims : report.removed_claims
  const sources = added ? report.added_sources : report.removed_sources
  const Icon = added ? Plus : Minus
  return <section className="grid min-w-0 content-start gap-3 wrap-anywhere">
    <h3 className="flex items-center gap-2 font-semibold"><Icon size={16} />{t(added ? 'compare.added' : 'compare.removed')}</h3>
    {!claims.length && !sources.length && !items.length && <p className="text-sm">{t('compare.none')}</p>}
    {!!claims.length && <div>
      <h4 className="font-medium">{t('compare.claims')}</h4>
      <ul className="list-disc space-y-1 pl-5">{claims.map(c => <li key={c}>{c}</li>)}</ul>
    </div>}
    {!!sources.length && <div className="grid gap-1">
      <h4 className="font-medium">{t('compare.sources')}</h4>
      {sources.map(s => <span className="text-sm" key={s}>{s}</span>)}
    </div>}
    {!!items.length && <h4 className="font-medium">{t('compare.links', { n: items.length })}</h4>}
    {items.map((item, index) => <div key={index} className={'grid gap-2 rounded-lg p-3 ' + (added ? 'bg-sky' : 'bg-muted')}>
      <p className="text-sm font-medium">{item.claim}</p>
      <q className="font-serif whitespace-pre-wrap">{item.quote}</q>
      <span className="text-xs text-muted-foreground">{item.location}</span>
      {item.placement && <span className="text-xs">{item.placement}</span>}
    </div>)}
  </section>
}

function Differences({ report }: { report: Report }) {
  const { t } = useTranslation()
  return <Tabs defaultValue="text" className="min-w-0 gap-4">
    <TabsList className="grid w-full grid-cols-3 max-sm:[&>button]:px-1 max-sm:[&>button]:text-xs max-sm:[&>button]:whitespace-normal">
      <TabsTrigger value="text">{t('compare.text')}</TabsTrigger>
      <TabsTrigger value="evidence">{t('compare.evidence')}</TabsTrigger>
      <TabsTrigger value="quality">{t('compare.metrics')}</TabsTrigger>
    </TabsList>
    <TabsContent value="text" className="grid min-w-0 gap-3">
      {!report.changes.length && <p className="panel p-4">{t('compare.noText')}</p>}
      {report.changes.map((part, i) => <div key={i} className="panel grid min-w-0 overflow-hidden md:grid-cols-2">
        {(['before', 'after'] as const).map(key => {
          const left = key === 'before'
          return <div key={key} className={'grid min-w-0 content-start gap-2 p-4 ' + (left ? 'bg-muted/50' : 'bg-sky')}>
            <span className="text-xs font-semibold text-muted-foreground">
              {t(left ? 'compare.left' : 'compare.right')} · {t('compare.line', { n: left ? part.left_line : part.right_line })}
            </span>
            <p className="font-serif leading-relaxed whitespace-pre-wrap wrap-anywhere">{part[key] || '—'}</p>
          </div>
        })}
      </div>)}
    </TabsContent>
    <TabsContent value="evidence" className="panel grid min-w-0 gap-4 p-4 sm:p-5">
      <p className="border-b pb-3 text-sm text-muted-foreground">{t('compare.exact')}</p>
      <div className="grid min-w-0 gap-6 md:grid-cols-2">
        <EvidenceSide report={report} added={false} /><EvidenceSide report={report} added />
      </div>
    </TabsContent>
    <TabsContent value="quality"><Statistics report={report} /></TabsContent>
  </Tabs>
}

function Results({ left, right }: { left: string; right: string }) {
  const { t } = useTranslation()
  const { me } = useSession()
  const query = useQuery({
    queryKey: ['comparison', left, right, me?.id], gcTime: 0, staleTime: 0, retry: false,
    queryFn: () => call(api.GET('/api/v1/comparisons', { params: { query: { left, right } } })),
  })
  const data = query.data
  return <>
    <div className="flex flex-wrap gap-2">
      <Link to={comparePath(right, left)} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        <ArrowLeftRight />{t('compare.swap')}
      </Link>
      <Link to={comparePath(left)} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{t('compare.change')}</Link>
      <CopyButton label={t('compare.copy')} text={window.location.href} />
    </div>
    {query.isPending && <p role="status">{t('common.loading')}</p>}
    {query.isError && <FormError error={errorText(query.error)} onRetry={() => void query.refetch()} />}
    {data && <>
      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        <Side side="left" data={data.left} /><Side side="right" data={data.right} />
      </div>
      <div className="grid gap-1">
        <h2 className="text-lg font-semibold">{t(data.same_result ? 'compare.same' : 'compare.changed')}</h2>
        <p className="text-sm text-muted-foreground">{t('compare.summary', {
          removed: data.removed.length, added: data.added.length, kept: data.retained,
        })}</p>
      </div>
      {!data.same_result && !data.changes.length && !data.added.length && !data.removed.length
        && !data.added_sources.length && !data.removed_sources.length && <p>{t('compare.order')}</p>}
      <Differences report={data} />
    </>}
  </>
}

export function ComparePage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const left = params.get('left') ?? '', right = params.get('right')
  if (!reference.test(left) || (right && !reference.test(right))) {
    return <MissingPage message={t('compare.invalid')} to="/feed" back={t('nav.feed')} />
  }
  return <section className="mx-auto grid min-w-0 max-w-5xl gap-5">
    <Link className="text-link w-fit" to={path(left)}><ArrowLeft size={16} />{t('compare.back')}</Link>
    <h1 className="page-title">{t('tree.compare')}</h1>
    {right ? <Results left={left} right={right} /> : <Picker left={left} />}
  </section>
}
