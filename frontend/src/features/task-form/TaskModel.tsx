import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useModels } from '@/entities/catalog'
import { errorText } from '@/shared/api'
import { FormError, SelectField } from '@/shared/ui'

type Selection = { provider_id: number; model_id: number }

// One workspace catalog snapshot keeps both lists in sync during refetches.
export function useTaskModel(workspaceId: number, initial?: Selection) {
  const { t } = useTranslation()
  const catalog = useModels(workspaceId)
  const [provider, setProvider] = useState(initial ? String(initial.provider_id) : '')
  const [model, setModel] = useState(initial ? String(initial.model_id) : '')
  const available = (catalog.data ?? []).filter((item) => item.available)
  const providers = new Map(available.map((item) => [
    String(item.provider_id), item.provider_name ?? t('task.providerNumber', { id: item.provider_id }),
  ]))
  const providerId = provider || (providers.size === 1 ? String(available[0].provider_id) : '')
  const choices = available.filter((item) => String(item.provider_id) === providerId)
  const modelId = model || (choices.length === 1 ? String(choices[0].id) : '')
  const selected = choices.find((item) => String(item.id) === modelId)
  const selection = selected && { provider_id: selected.provider_id, model_id: selected.id }
  const changed = initial && (provider !== String(initial.provider_id) || model !== String(initial.model_id))
  const stale = (provider && !providers.has(provider)) || (model && !selected)

  return {
    selection,
    label: selected?.name,
    provider: providers.get(providerId),
    changed,
    loading: catalog.isPending,
    empty: catalog.isSuccess && !available.length,
    fields: (
      <>
        <SelectField
          id="task-provider"
          label={t('task.provider')}
          value={providers.has(providerId) ? providerId : ''}
          onChange={(value) => {
            setProvider(value)
            setModel('')
          }}
          options={[
            ...(!providers.has(providerId) ? [{ value: '', label: t('task.chooseProvider') }] : []),
            ...Array.from(providers, ([value, label]) => ({ value, label })),
          ]}
          hint={(providers.get(providerId)?.length ?? 0) > 32 ? providers.get(providerId) : undefined}
        />
        <SelectField
          id="task-model"
          label={t('task.model')}
          value={selected ? modelId : ''}
          disabled={!choices.length}
          onChange={setModel}
          options={[
            ...(!selected ? [{ value: '', label: t('task.chooseModel') }] : []),
            ...choices.map((item) => ({ value: String(item.id), label: item.name })),
          ]}
        />
        {catalog.isError && <FormError error={errorText(catalog.error)} onRetry={() => void catalog.refetch()} />}
        {catalog.isSuccess && stale && <FormError error={t('task.staleModel')} />}
      </>
    ),
  }
}
