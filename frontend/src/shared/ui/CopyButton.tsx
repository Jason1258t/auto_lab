import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from './button'

export function CopyButton({ label, text }: { label: string; text: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState('')
  const [manual, setManual] = useState(false)
  const success = copied === text
  return <div className="grid min-w-0 justify-items-start gap-1">
    <Button type="button" size="sm" variant="outline" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text)
        setCopied(text)
        setManual(false)
      } catch {
        setManual(true)
        setCopied('')
      }
    }}>
      {success ? <Check /> : <Copy />}{label}
    </Button>
    {success && <span role="status" className="text-sm">{t('common.copied')}</span>}
    {manual && <label className="grid w-full gap-1 text-sm">{t('common.manualCopy')}
      <textarea className="rounded border bg-card p-2" readOnly value={text} onFocus={e => e.target.select()} />
    </label>}
  </div>
}
