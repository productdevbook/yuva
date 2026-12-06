import { useLingui } from "@lingui/react/macro"

import type { Conversation } from "@/lib/api"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useTrashFacts() {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const day = (iso?: string) =>
    iso ? new Intl.DateTimeFormat(i18n.locale, { dateStyle: "medium" }).format(new Date(iso)) : ""
  return (c: Conversation) => {
    const by = c.trashed_by
    const member = by?.member_id ? members.get(by.member_id) : undefined
    const who = member ? memberName(member) : by?.api_key_id ? t`an API key` : ""
    const date = day(c.trashed_at)
    const until = day(c.deletes_at)
    return [who ? t`Deleted by ${who} on ${date}` : t`Deleted on ${date}`, until && t`Deleted for good on ${until}`]
      .filter(Boolean)
      .join(" · ")
  }
}
