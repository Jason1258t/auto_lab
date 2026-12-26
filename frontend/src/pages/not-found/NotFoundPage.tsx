import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <section className="panel grid justify-items-center gap-5 py-20 text-center">
      <h1 className="page-title">{t('notFound.title')}</h1>
      <Link to="/" className="text-primary underline-offset-4 hover:underline">
        {t('notFound.back')}
      </Link>
    </section>
  )
}
