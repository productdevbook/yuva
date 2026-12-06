import { useLingui } from "@lingui/react/macro"

import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"
import { formatWhen } from "@/lib/format"
import { memberName, useMemberMap } from "@/lib/workspace"

export function useReplyStatus({ note, editing, notified, saveState }: Reply) {
  const { t, i18n } = useLingui()
  const { inbox } = useCurrent()
  const members = useMemberMap()
  const owner = inbox?.owner_member_id ? members.get(inbox.owner_member_id) : undefined
  const hint = () => {
    if (editing) {
      const when = editing.scheduled_at ? formatWhen(editing.scheduled_at, i18n.locale) : ""
      return when ? t`Editing the message scheduled for ${when}` : t`Editing a draft that could not be sent`
    }
    if (note)
      return notified ? t`${notified} will be notified` : t`Only your team sees this. Type @ to mention someone.`
    if (inbox?.mailbox?.access !== "send" || !inbox.owner_member_id) return ""
    const name = owner ? memberName(owner) : t`the owner`
    return t`Sending on behalf of ${name}`
  }
  const saved = { saving: t`Saving…`, saved: t`Saved`, failed: t`Not saved`, idle: "" }
  return { hint: hint(), saved: saved[saveState] }
}
