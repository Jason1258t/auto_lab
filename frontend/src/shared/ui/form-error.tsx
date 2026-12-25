import { useTranslation } from 'react-i18next'

import { Button } from './button'
import { Alert, AlertDescription } from './alert'

/** An error text from the API, or nothing. */
export function FormError({ error, onRetry }: {
  error: string | null | undefined
  onRetry?: () => void
}) {
  const { t } = useTranslation()
  if (!error) return null
  return (
    <Alert variant="destructive">
      <AlertDescription>{error}</AlertDescription>
      {onRetry && (
        <Button type="button" className="mt-2 justify-self-start" variant="outline" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </Alert>
  )
}
