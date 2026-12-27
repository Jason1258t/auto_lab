import { BookOpen, Type } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatDateTime } from '@/shared/lib/format'
import { Alert, AlertDescription, Button, Card, CardContent, CardHeader, CardTitle, Markdown } from '@/shared/ui'

import { unsourcedCount, type Source, type Work } from './model'

/** Every source with the exact quotes taken from it (the evidence chain:
 *  works → work_revisions → work_sources → quotes). */
function Evidence({ sources }: { sources: Source[] }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('work.evidence')}</CardTitle>
      </CardHeader>
      <CardContent>
        {sources.length === 0 && <p className="text-muted-foreground">{t('work.noSources')}</p>}
        <ol className="grid gap-4">
          {sources.map((source) => (
            <li key={source.id} className="grid gap-3 border-t pt-4">
              <div className="grid gap-1">
                {source.kind === 'web' && /^https?:\/\//i.test(source.location) ? (
                  <a
                    href={source.location}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="font-medium text-primary underline underline-offset-2"
                  >
                    {source.title}
                  </a>
                ) : (
                  <span className="font-medium">{source.title}</span>
                )}
                <span className="text-xs break-all text-muted-foreground">
                  {source.location} · {t('work.accessed', { date: formatDateTime(source.accessed_at) })}
                </span>
              </div>
              <ul className="grid gap-2">
                {source.quotes.map((quote) => (
                  <li key={quote.id} className="grid gap-2 rounded-r-lg border-l-2 border-primary bg-muted/50 p-4">
                    <span className="text-sm">{quote.claim}</span>
                    <q className="font-serif text-[15px] leading-relaxed text-muted-foreground italic">{quote.quote}</q>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}

/** The text of a work and the evidence. `forReview` adds a warning about
 *  sentences without a source (the marks stay visible either way). Also
 *  used for publications, which carry the same text and sources. */
export function WorkView({
  work,
  title,
  forReview = true,
}: {
  work: Pick<Work, 'text' | 'sources'> & { updated_at?: string }
  title?: string
  forReview?: boolean
}) {
  const { t } = useTranslation()
  const [large, setLarge] = useState(false)
  const heading = /^# ([^\n]+)\n/.exec(work.text)
  const text = heading && heading[1].trim() === title ? work.text.slice(heading[0].length) : work.text
  const minutes = Math.max(1, Math.ceil(text.trim().split(/\s+/).length / 220))
  const unsourced = unsourcedCount(work.text)
  return (
    <div id="work-text" tabIndex={-1} className="grid min-w-0 gap-4 scroll-mt-4">
      {forReview && unsourced > 0 && (
        <Alert variant="destructive">
          <AlertDescription>{t('work.unsourced', { count: unsourced })}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent>
          <div className="mb-6 flex flex-wrap items-center gap-3 border-b pb-4 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <BookOpen size={16} />
              {t('work.readTime', { minutes })}
            </span>
            {work.updated_at && <span>{t('work.updated', { date: formatDateTime(work.updated_at) })}</span>}
            {work.sources.length > 0 && (
              <a href="#work-evidence" className="text-link">
                {t('work.jump', { count: work.sources.length })}
              </a>
            )}
            <Button
              className="ml-auto aria-pressed:bg-accent aria-pressed:text-primary"
              variant="outline"
              size="sm"
              aria-pressed={large}
              onClick={() => setLarge(!large)}
            >
              <Type />
              {t('work.large')}
            </Button>
          </div>
          <div
            className={
              'reading mx-auto max-w-[66ch] font-serif ' + (large ? 'text-xl sm:text-[22px]' : 'text-base sm:text-lg')
            }
          >
            <Markdown text={text} />
          </div>
        </CardContent>
      </Card>
      {/* Works without sources (code pipelines) have no evidence card. */}
      {work.sources.length > 0 && (
        <section id="work-evidence" tabIndex={-1} className="grid min-w-0 scroll-mt-4 gap-3 wrap-anywhere">
          <Evidence sources={work.sources} />
          <a href="#work-text" className="w-fit text-sm font-medium text-primary hover:underline">
            {t('work.backToText')}
          </a>
        </section>
      )}
    </div>
  )
}
