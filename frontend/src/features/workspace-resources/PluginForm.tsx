import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAddResource, type Workspace } from '@/entities/workspace'
import { errorText } from '@/shared/api'
import { Button, FormError, FormField } from '@/shared/ui'

const example = JSON.stringify({
  version: 1, input: 'research.survey_terms', operation: 'unique_lines', max_chars: 1000,
}, null, 2)

export function PluginForm({ workspace }: { workspace: Workspace }) {
  const { t } = useTranslation()
  const add = useAddResource(workspace.id)
  const [name, setName] = useState('')
  const [manifest, setManifest] = useState(example)
  return (
    <form className="grid gap-3 rounded-xl border bg-card p-4 [&_textarea]:min-h-44 [&_textarea]:font-mono"
      onSubmit={(e) => {
        e.preventDefault()
        add.mutate({ name: name.trim(), kind: 'plugin', content: manifest.trim() }, {
          onSuccess: () => { setName(''); setManifest(example) },
        })
      }}>
      <FormField id="plugin-name" label={t('library.name')} value={name} onChange={setName} maxLength={100} />
      <FormField id="manifest" label={t('cloud.manifest')} value={manifest} onChange={setManifest}
        hint={t('cloud.rules')} multiline maxLength={8000} />
      {add.isError && <FormError error={errorText(add.error)} />}
      <Button className="justify-self-start" type="submit" disabled={add.isPending || !name.trim() || !manifest.trim()}>
        {t('cloud.installPlugin')}
      </Button>
    </form>
  )
}
