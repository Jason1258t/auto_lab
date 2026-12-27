import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { adminKeys, type Provider } from '@/entities/admin'
import { api, call, errorText } from '@/shared/api'
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FormError,
  FormField,
  SelectField,
} from '@/shared/ui'

const ADAPTERS = ['ollama', 'openai_compatible', 'anthropic'] as const

function ProviderForm({ onDone, provider }: { onDone: () => void; provider?: Provider }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [values, setValues] = useState({ name: provider?.name ?? '', adapter: provider?.adapter ?? 'ollama', baseUrl: provider?.base_url ?? '', secretId: '' })
  const set = (key: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [key]: value }))
  const [clear, setClear] = useState(false)
  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        name: values.name.trim(),
        adapter: values.adapter as (typeof ADAPTERS)[number],
        base_url: values.baseUrl.trim() || null,
        ...(!provider || values.secretId.trim() || clear ? { secret_id: clear ? null : values.secretId.trim() || null } : {}),
      }
      return provider
        ? call(api.PATCH('/api/v1/admin/model-providers/{provider_id}', { params: { path: { provider_id: provider.id } }, body }))
        : call(api.POST('/api/v1/admin/model-providers', { body }))
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: adminKeys.providers })
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'models'] })
      await queryClient.invalidateQueries({ queryKey: adminKeys.models })
      onDone()
    },
  })
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate()
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t(provider ? 'admin.editProvider' : 'admin.addProvider')}</DialogTitle>
      </DialogHeader>
      <FormField id="provider-name" label={t('admin.providerName')} value={values.name} onChange={set('name')} maxLength={100} />
      <SelectField
        id="provider-adapter"
        label={t('admin.adapter')}
        hint={t('admin.adapterHint')}
        value={values.adapter}
        onChange={set('adapter')}
        options={ADAPTERS.map((a) => ({ value: a, label: a }))}
      />
      <FormField id="provider-url" label={t('admin.baseUrl')} hint={t('admin.baseUrlHint')} value={values.baseUrl} onChange={set('baseUrl')} required={false} />
      {provider && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={clear} onChange={e => setClear(e.target.checked)} />
        {t('admin.clearSecret')}
      </label>}
      {!clear && <FormField id="provider-secret" label={t('admin.secretId')} hint={t('admin.secretIdHint') + (provider ? ' ' + t('admin.keepSecret') : '')} value={values.secretId} onChange={set('secretId')} required={false} />}
      <FormError error={mutation.isError ? errorText(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending || !values.name.trim()}>
          {t(provider ? 'workspace.save' : 'admin.addProvider')}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AddProviderButton({ provider }: { provider?: Provider } = {}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={provider ? 'outline' : 'default'} size={provider ? 'sm' : 'default'}>
        {provider ? t('admin.editNamed', { name: provider.name }) : t('admin.addProvider')}
      </Button>} />
      <DialogContent className="sm:max-w-lg">{open && <ProviderForm provider={provider} onDone={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  )
}
