// Markdown from the backend (model output, quotes from web pages). Safe
// by design: react-markdown never renders raw HTML and drops unsafe links
// (javascript: and similar). Links open in a new tab without a referrer.
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import ReactMarkdown, { type Components } from 'react-markdown'

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return ''
}

const components: Components = {
  h1: ({ children, node }) => (
    <h2 id={'section-' + node?.position?.start.line} tabIndex={-1} className="font-heading text-2xl font-semibold">
      {children}
    </h2>
  ),
  h2: ({ children, node }) => (
    <h3 id={'section-' + node?.position?.start.line} tabIndex={-1} className="mt-4 font-heading text-[1.3em] font-bold">
      {children}
    </h3>
  ),
  h3: ({ children }) => <h4 className="mt-3 font-heading font-bold">{children}</h4>,
  p: ({ children }) => <p className="leading-[1.85]">{children}</p>,
  ul: ({ children }) => <ul className="ml-6 list-disc">{children}</ul>,
  ol: ({ children }) => <ol className="ml-6 list-decimal">{children}</ol>,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="text-primary underline underline-offset-2"
    >
      {children}
    </a>
  ),
  // "*(⚠ no source)*" from the write step: make it stand out for the reviewer.
  em: ({ children }) =>
    textOf(children).includes('⚠') ? (
      <em className="rounded bg-destructive/10 px-1 text-sm text-destructive not-italic">{children}</em>
    ) : (
      <em>{children}</em>
    ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-primary pl-5 text-muted-foreground">{children}</blockquote>
  ),
  code: ({ children }) => <code className="rounded bg-muted px-1 text-sm">{children}</code>,
  pre: ({ children }) => <pre className="overflow-auto rounded-md bg-muted p-3 text-sm">{children}</pre>,
  img: ({ alt }) => <span className="text-muted-foreground">[{alt}]</span>, // no images from outside
}

const Body = memo(function Body({ text }: { text: string }) {
  return <ReactMarkdown components={components}>{text}</ReactMarkdown>
})

export function Markdown({ text }: { text: string }) {
  const { t } = useTranslation()
  const body = useRef<HTMLDivElement>(null)
  const [sections, setSections] = useState<{ id: string; label: string }[]>([])
  // Use the rendered headings so code blocks and inline formatting work.
  useEffect(() => {
    const headings = body.current?.querySelectorAll('h2[id], h3[id]') ?? []
    setSections(Array.from(headings, (el) => ({ id: el.id, label: el.textContent ?? '' })).filter((s) => s.label))
  }, [text])
  return (
    <>
      {sections.length >= 3 && (
        <details className="mb-5 rounded-xl bg-muted px-4 py-3 font-sans text-sm">
          <summary className="font-bold">{t('work.contents')}</summary>
          <ol className="mt-2 grid list-decimal gap-2 pl-5">
            {sections.map((s) => (
              <li key={s.id}>
                <a className="text-link" href={'#' + s.id}>
                  {s.label}
                </a>
              </li>
            ))}
          </ol>
        </details>
      )}
      <div ref={body} className="grid grid-cols-1 gap-5 wrap-anywhere">
        <Body text={text} />
      </div>
    </>
  )
}
