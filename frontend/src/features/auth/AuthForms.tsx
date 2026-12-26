import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { useSession } from '@/entities/session'
import { Button, FormError, FormField } from '@/shared/ui'

import { useAuthForm } from './useAuthForm'

function SwitchLink({ question, to, label }: { question: string; to: string; label: string }) {
  const location = useLocation() // keep "where to return" when switching forms
  return (
    <p className="text-center text-sm text-muted-foreground">
      {question}{' '}
      <Link to={to} state={location.state} className="font-bold text-primary underline underline-offset-4">
        {label}
      </Link>
    </p>
  )
}

function PasswordField({ value, onChange, signup = false }: {
  value: string
  onChange: (value: string) => void
  signup?: boolean
}) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <div className="relative [&_input]:pr-12">
      <FormField id="password" label={t('auth.password')} type={visible ? 'text' : 'password'}
        value={value} onChange={onChange} hint={signup ? t('auth.passwordHint') : undefined}
        autoComplete={signup ? 'new-password' : 'current-password'} />
      <button type="button" className="absolute top-[22px] right-0 grid size-11 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
        aria-label={t(visible ? 'auth.hidePassword' : 'auth.showPassword')} onClick={() => setVisible(!visible)}>
        <Icon size={18} />
      </button>
    </div>
  )
}

export function LoginForm() {
  const { t } = useTranslation()
  const { login } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const form = useAuthForm(() => login(email, password))
  return (
    <form onSubmit={form.onSubmit} className="grid gap-4">
      <FormField id="email" label={t('auth.email')} type="email" value={email} onChange={setEmail} autoComplete="email" />
      <PasswordField value={password} onChange={setPassword} />
      <FormError error={form.error} />
      <Button type="submit" disabled={form.busy}>
        {t('auth.login')}
      </Button>
      <SwitchLink question={t('auth.noAccount')} to="/signup" label={t('auth.signup')} />
    </form>
  )
}

export function SignupForm() {
  const { t } = useTranslation()
  const { signup } = useSession()
  const [values, setValues] = useState({ email: '', username: '', display_name: '', password: '' })
  const set = (key: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [key]: value }))
  const form = useAuthForm(() => signup(values))
  return (
    <form onSubmit={form.onSubmit} className="grid gap-4">
      <FormField id="email" label={t('auth.email')} type="email" value={values.email} onChange={set('email')} autoComplete="email" />
      <FormField id="username" label={t('auth.username')} value={values.username} onChange={set('username')} hint={t('auth.usernameHint')} autoComplete="username" />
      <FormField id="display_name" label={t('auth.displayName')} value={values.display_name} onChange={set('display_name')} autoComplete="name" />
      <PasswordField signup value={values.password} onChange={set('password')} />
      <FormError error={form.error} />
      <Button type="submit" disabled={form.busy}>
        {t('auth.signup')}
      </Button>
      <SwitchLink question={t('auth.haveAccount')} to="/login" label={t('auth.login')} />
    </form>
  )
}
