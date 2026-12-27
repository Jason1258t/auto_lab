import { useMutation } from '@tanstack/react-query'
import { ChevronDown, KeyRound, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { useSession, type Me } from '@/entities/session'
import { errorText } from '@/shared/api'
import { Button, Dialog, DialogContent, DialogTitle, DialogTrigger, FormError, FormField } from '@/shared/ui'

export function Account({ me }: { me: Me }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { rename, logoutEverywhere, logout } = useSession()
  const [name, setName] = useState(me.display_name)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const save = useMutation({ mutationFn: rename, onSuccess: () => setOpen(false) })
  const exit = useMutation({ mutationFn: logout, onSettled: () => void navigate('/login') })
  const leave = useMutation({ mutationFn: logoutEverywhere, onSuccess: () => void navigate('/login') })
  return <Dialog open={open} onOpenChange={next => {
    if (next) {
      setName(me.display_name)
      setConfirm(false)
      save.reset()
      leave.reset()
    }
    setOpen(next)
  }}>
    <DialogTrigger render={<Button variant="ghost" className="gap-1 px-1" aria-label={t('account.open', { name: me.display_name })}>
      <span aria-hidden="true" className="tone grid size-8 place-items-center rounded-full font-bold">
        {me.display_name.slice(0, 1)}
      </span>
      <span className="hidden max-w-28 truncate text-sm font-semibold sm:block">{me.display_name}</span>
      <ChevronDown />
    </Button>} />
    <DialogContent>
      <DialogTitle>{t('account.title')} · @{me.username}</DialogTitle>
      <form className="grid gap-3" onSubmit={event => {
        event.preventDefault()
        if (name.trim()) save.mutate(name.trim())
      }}>
        <FormField id="account-name" label={t('account.name')} value={name} onChange={setName} maxLength={100} />
        {save.isError && <FormError error={errorText(save.error)} />}
        <Button type="submit" disabled={save.isPending || !name.trim() || name.trim() === me.display_name}>{t('workspace.save')}</Button>
      </form>
      <Link to="/library?tab=gateways" className="text-link flex items-center gap-2 py-2" onClick={() => setOpen(false)}>
        <KeyRound size={18} />{t('account.gateways')}
      </Link>
      <div className="grid gap-2 border-t pt-4">
        {!confirm && <Button variant="outline" disabled={exit.isPending} onClick={() => exit.mutate()}>
          <LogOut />{t('nav.logout')}
        </Button>}
        {confirm && <p>{t('account.warning')}</p>}
        {leave.isError && <FormError error={errorText(leave.error)} />}
        <Button variant="destructive" disabled={leave.isPending}
          onClick={() => confirm ? leave.mutate() : setConfirm(true)}>
          <LogOut />{t(confirm ? 'account.confirm' : 'account.all')}
        </Button>
        {confirm && <Button variant="outline" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>}
      </div>
    </DialogContent>
  </Dialog>
}
