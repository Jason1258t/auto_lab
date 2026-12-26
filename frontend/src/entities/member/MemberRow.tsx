import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { Member } from './model'

/** Name and username on the left; roles or actions on the right. */
export function MemberRow({ member, children }: { member: Member; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="tone grid size-10 shrink-0 place-items-center rounded-full font-bold"
          data-tone={member.user_id % 5}
        >
          {member.display_name.slice(0, 1)}
        </span>
        <div className="grid">
          <span className="font-medium">{member.display_name}</span>
          <span className="text-sm text-muted-foreground">
            @{member.username} · {t('members.id', { id: member.user_id })}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  )
}
