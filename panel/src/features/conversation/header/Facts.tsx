import { Plural, useLingui } from "@lingui/react/macro"
import { ClockIcon, ExternalLinkIcon } from "lucide-react"

import { ReturnedMark } from "@/components/ReturnedMark"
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

export function Facts({ waiting, count, compact }: { waiting?: string; count?: number; compact?: boolean }) {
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
  const first = firstName(name)
  const facts = [
    assigned && t`With ${assigned}`,
    state,
    (c.priority === "urgent" || c.priority === "high") && text.priority[c.priority],
    ...watchers.map((w) => {
      const who = firstName(w.name)
      return w.typing ? t`${who} is typing…` : t`${who} is looking`
    }),
  ].filter(Boolean)
  const pill = "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 leading-7 font-medium"
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span className="shrink-0 font-medium tabular-nums">#{c.number}</span>
      {c.snooze_returned_at && <ReturnedMark className="px-2.5 leading-7 font-medium" />}
      {waited && (
        <span className={`${pill} border-late/30 bg-late/10 text-late`}>
          <ClockIcon aria-hidden className="size-3.5" />
          {t`Waiting for a reply for ${waited}`}
        </span>
      )}
      {online && (
        <span className={`${pill} border-good/30 bg-good/10 text-good`}>
          <span aria-hidden className="size-2 rounded-full bg-good" />
          {t`${first} is online now`}
        </span>
      )}
      {!trashed && c.sla && <SlaBadge sla={c.sla} />}
      {(c.issues ?? []).map((l) => (
        <a
          key={l.id}
          href={l.url}
          target="_blank"
          rel="noreferrer"
          title={`${l.key} ${l.title}`}
          className={`${pill} max-w-72 border-border text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring`}
        >
          <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{l.title}</span>
          <span className="shrink-0 text-muted-foreground">· {l.state}</span>
        </a>
      ))}
      {!compact && (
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
      )}
      {compact && facts.length > 0 && <span className="min-w-0 text-xs">{facts.join(" · ")}</span>}
    </div>
  )
}
