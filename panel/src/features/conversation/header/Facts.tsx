import { useLingui } from "@lingui/react/macro"

import { SlaBadge } from "@/components/SlaBadge"
import { useContactPresence } from "@/features/contact/queries"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import { useWatchers } from "@/features/conversation/header/useWatchers"
import { useEnumText } from "@/lib/enums"
import { formatDateTime, formatWait } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useMinute } from "@/lib/sla"
import { sourceOf, useSourceText } from "@/lib/source"
import { memberName, useInboxes, useMemberMap } from "@/lib/workspace"

function useStateText() {
  const { t, i18n } = useLingui()
  const { c } = useCurrent()
  if (c.status === "pending") return t`Waiting for the customer`
  if (c.status === "snoozed" && c.snooze_until) {
    const until = formatDateTime(c.snooze_until, i18n.locale)
    return t`Snoozed until ${until}`
  }
  if (c.status === "open" && !c.assignee_id && c.assign_waiting_since) {
    const since = formatDateTime(c.assign_waiting_since, i18n.locale)
    return t`Waiting for an available teammate since ${since}`
  }
  return ""
}

export function Facts({ titled, waiting }: { titled: boolean; waiting?: string }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { c, channel, name, inbox, trashed } = useCurrent()
  const sourceText = useSourceText()
  const me = useSession().membership.member_id
  const members = useMemberMap()
  const several = (useInboxes().data ?? []).length > 1
  const online = useContactPresence(c.contact_id).data?.online
  const now = useMinute()
  const state = useStateText()
  const watchers = useWatchers(c.id)
  const assignee = c.assignee_id && c.assignee_id !== me ? members.get(c.assignee_id) : undefined
  const assigned = assignee ? firstName(memberName(assignee)) : ""
  const seconds = waiting ? (now - Date.parse(waiting)) / 1000 : 0
  const waited = !state && c.status === "open" && seconds >= 60 ? formatWait(seconds, i18n.locale) : ""
  const source = sourceOf(c, channel)
  const place = [several && inbox?.name, source && sourceText[source]].filter(Boolean).join(", ")
  const person = [titled && name, online && t`Online now`].filter(Boolean).join(" · ")
  const facts = [
    place,
    assigned && t`With ${assigned}`,
    state,
    waited && t`Waiting for ${waited}`,
    (c.priority === "urgent" || c.priority === "high") && text.priority[c.priority],
    ...watchers.map((w) => {
      const who = firstName(w.name)
      return w.typing ? t`${who} is typing…` : t`${who} is looking`
    }),
  ].filter(Boolean)
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
      <span className="truncate">
        {person && <span className="xl:hidden">{`${person} · `}</span>}
        {facts.join(" · ")}
      </span>
      {!trashed && c.sla && <SlaBadge sla={c.sla} />}
    </div>
  )
}
