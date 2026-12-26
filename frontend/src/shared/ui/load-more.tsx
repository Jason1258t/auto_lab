import { useTranslation } from 'react-i18next'

import { Button } from './button'

export function LoadMore({
  list,
  filters = false,
}: {
  filters?: boolean
  list: { hasNextPage: boolean; isFetching: boolean; fetchNextPage: () => Promise<unknown> }
}) {
  const { t } = useTranslation()
  if (!list.hasNextPage) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
      {filters && t('common.loaded')}
      <Button variant="outline" disabled={list.isFetching} onClick={() => void list.fetchNextPage()}>
        {t('library.more')}
      </Button>
    </div>
  )
}
