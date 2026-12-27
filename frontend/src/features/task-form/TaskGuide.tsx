import { ChevronRight } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { components } from '@/shared/api'
import { DialogHeader, DialogTitle } from '@/shared/ui'

export type GuideContext =
  | { editing: true; pipeline: string }
  | {
      editing?: false
      pipeline?: string
      model?: string
      loading: boolean
      missing: 'task.noPipelines' | 'task.noModels' | null
      required?: components['schemas']['PipelineInputOut']
      previewError: boolean
      attached: boolean
    }

function Companion() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-9 shrink-0" fill="var(--card)"
      stroke="var(--ink)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <g className="dark:fill-foreground">
        <path d="M12 44q0-12 12-12t12 12Z" />
        <circle cx="24" cy="40" r="2" fill="var(--sun)" />
        <g transform="rotate(-6 24 24)">
          <path d="m31 12 3-7" />
          <circle cx="34" cy="5" r="3" fill="var(--sun)" />
          <rect x="2" y="18" width="44" height="11" rx="4" />
          <rect x="6" y="10" width="36" height="26" rx="9" />
          <rect x="10" y="14" width="28" height="18" rx="6" fill="var(--scrim)" stroke="none" />
          <g stroke="var(--sky)" className="dark:stroke-foreground">
            <path d="M18 20v5m12-5v5" strokeWidth="6" opacity=".22" />
            <path d="M18 20v5m12-5v5" strokeWidth="2.8" />
            <path d="M22 26q2 2.5 4 0" fill="none" />
          </g>
        </g>
      </g>
    </svg>
  )
}

export function TaskGuide({ heading, context, hasTitle, hasInput }: {
  heading: string
  context: GuideContext
  hasTitle: boolean
  hasInput: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const id = useId()

  function tip() {
    const { pipeline } = context
    if (!context.editing && context.missing && !context.loading) return t(context.missing)
    if (!pipeline && !context.editing) return t('draft.select')
    if (!hasInput) {
      switch (pipeline) {
        case 'refactor': return t('taskGuide.refactor')
        case 'code':
        case 'python_cli': return t('taskGuide.code')
        case 'search_plan': return t('taskGuide.searchPlan')
        case 'research':
        case 'deep_research': return t('taskGuide.research')
        default: return t('taskGuide.input')
      }
    }
    if (!hasTitle) return t('taskGuide.title')
    if (context.editing) return t('taskGuide.edit', { pipeline })
    if (context.loading) return t('common.loading')
    if (context.required) {
      const slot = context.required
      const name = slot.name ?? t('library.' + slot.kind)
      return t(slot.choices.length ? 'taskGuide.choose' : 'taskGuide.install', { name })
    }
    if (context.previewError) return t('task.unavailable')
    if (context.attached) return t('taskGuide.attached')
    if (!context.model) return t('task.chooseProviderModel')
    return t('taskGuide.ready', { model: context.model })
  }

  return (
    <DialogHeader>
      <div className="flex items-center justify-between gap-2 pr-7">
        <DialogTitle className="pr-0">{heading}</DialogTitle>
        <button
          type="button"
          className="group -my-1.5 flex min-h-10 shrink-0 items-center gap-1 rounded-md px-1 text-sm font-semibold text-primary hover:bg-sky aria-expanded:bg-sky"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <Companion />
          <span className="sr-only sm:not-sr-only">{t('taskGuide.label')}</span>
          <ChevronRight aria-hidden="true" className="size-4 group-aria-expanded:rotate-90 motion-safe:transition-transform" />
        </button>
      </div>
      <p className="text-sm text-muted-foreground">{t(context.editing ? 'draft.editHint' : 'task.beforeQueue')}</p>
      <p id={id} hidden={!open} aria-live="polite" className="border-l-2 border-primary bg-sky px-3 py-2 text-sm">
        {open && tip()}
      </p>
    </DialogHeader>
  )
}
