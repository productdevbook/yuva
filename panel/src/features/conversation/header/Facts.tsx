import { useLingui } from "@lingui/react/macro"

import { ReturnedMark } from "@/components/ReturnedMark"
import { useContactPresence } from "@/features/contact/queries"
import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import { formatDateTime, formatShort, formatWait } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { sourceOf, useSourceText } from "@/lib/source"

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

export function Subline({ waiting }: { waiting?: string }) {
  const { t, i18n } = useLingui()
  const { c, channel, name } = useCurrent()
  const sourceText = useSourceText()
  const product = productOf(useProducts(), c.inbox_id)?.inbox
  const online = useContactPresence(c.contact_id).data?.online
  const now = useMinute()
  const state = useStateText()
  const seconds = waiting ? (now - Date.parse(waiting)) / 1000 : 0
  const waited = !state && c.status === "open" && seconds >= 60 ? formatWait(seconds, i18n.locale) : ""
  const source = sourceOf(c, channel)
  const first = firstName(name)
  const parts = [
    name,
    product?.name,
    source && sourceText[source],
    formatShort(c.created_at, i18n.locale),
    `#${c.number}`,
    state || (waited && t`Waiting for a reply for ${waited}`),
    online && t`${first} is online now`,
  ].filter(Boolean)
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px] text-ink-quiet">
      {c.snooze_returned_at && <ReturnedMark icon />}
      <span className="truncate" dir="auto">
        {parts.join(" · ")}
      </span>
    </span>
  )
}
