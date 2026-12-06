import { Plural, useLingui } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"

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

export function Facts({ waiting, count }: { waiting?: string; count?: number }) {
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
  const from = [several && inbox?.name, source && sourceText[source]].filter(Boolean).join(", ")
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short" }).format(new Date(c.created_at))
  const facts = [
    online && t`Online now`,
    assigned && t`With ${assigned}`,
    state,
    (c.priority === "urgent" || c.priority === "high") && text.priority[c.priority],
    ...watchers.map((w) => {
      const who = firstName(w.name)
      return w.typing ? t`${who} is typing…` : t`${who} is looking`
    }),
  ].filter(Boolean)
  const status = {
    open: [t`Open`, "bg-good"],
    pending: [t`Waiting`, "bg-warn"],
    snoozed: [t({ message: "Snoozed", context: "mail folder" }), "bg-muted-foreground"],
    closed: [t`Done`, "bg-primary"],
  }[c.status]
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-2.5 leading-7 font-medium text-foreground">
        <span aria-hidden className={`size-2 rounded-full ${status[1]}`} />
        {status[0]}
      </span>
      {waited && (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-late/30 bg-late/10 px-2.5 leading-7 font-medium text-late">
          <ClockIcon aria-hidden className="size-3.5" />
          {t`Waiting for a reply for ${waited}`}
        </span>
      )}
      <span className="min-w-0">
        <span className="font-medium text-foreground">{name}</span>{" "}
        {from ? t`wrote from ${from} on ${day}` : t`wrote on ${day}`}
        {count !== undefined && count > 0 && (
          <>
            {" · "}
            <Plural value={count} one="# message" other="# messages" />
          </>
        )}
        {facts.length > 0 && ` · ${facts.join(" · ")}`}
      </span>
      {!trashed && c.sla && <SlaBadge sla={c.sla} />}
    </div>
  )
}
