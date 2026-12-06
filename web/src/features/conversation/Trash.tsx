import { useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import type { Conversation } from "@/lib/api"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useTrashFacts(c: Conversation) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const day = (iso?: string) =>
    iso ? new Intl.DateTimeFormat(i18n.locale, { dateStyle: "medium" }).format(new Date(iso)) : ""
  const by = c.trashed_by
  const member = by?.member_id ? members.get(by.member_id) : undefined
  const who = member ? memberName(member) : by?.api_key_id ? t`an API key` : ""
  const date = day(c.trashed_at)
  const until = day(c.deletes_at)
  return {
    deleted: who ? t`Deleted by ${who} on ${date}` : t`Deleted on ${date}`,
    until: until ? t`Deleted for good on ${until}` : "",
  }
}

export function TrashLine({ c }: { c: Conversation }) {
  const facts = useTrashFacts(c)
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-caption text-faint" data-testid="row-trash">
      <Trash2Icon className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{[facts.deleted, facts.until].filter(Boolean).join(" · ")}</span>
    </span>
  )
}
