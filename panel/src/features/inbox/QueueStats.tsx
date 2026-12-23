import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import type { InboxAddress } from "@/features/inbox/address"
import { useListCounts } from "@/features/inbox/queries"
import type { ConversationListItem } from "@/lib/api"
import { formatWait } from "@/lib/format"
import { slaState, useMinute } from "@/lib/sla"
import { useSlaPolicies } from "@/lib/workspace"

const LINK = "rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"

export function QueueStats({ address, rows }: { address: InboxAddress; rows: ConversationListItem[] }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const policies = useSlaPolicies().data
  const counts = useListCounts(address).data
  const { href } = address
  const state = (c: ConversationListItem) =>
    c.sla
      ? slaState(
          c.sla,
          policies?.find((p) => p.id === c.sla?.policy_id),
          now
        )
      : undefined
  const breached = rows.filter((c) => state(c) === "breached").length
  const soon = rows.filter((c) => state(c) === "due_soon").length
  const unassigned = counts?.unassigned ?? rows.filter((c) => !c.assignee_id).length
  const waiting = counts?.all ?? rows.length
  const longest = rows
    .filter((c) => c.waiting_since)
    .reduce<ConversationListItem | undefined>(
      (a, c) => (!a || Date.parse(c.waiting_since!) < Date.parse(a.waiting_since!) ? c : a),
      undefined
    )
  const n = new Intl.NumberFormat(i18n.locale)
  const wait = longest?.waiting_since
    ? formatWait(Math.max(60, (now - Date.parse(longest.waiting_since)) / 1000), i18n.locale)
    : ""
  return (
    <footer
      aria-label={t`State of the queue`}
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-2.5 text-[13px] text-ink-quiet"
    >
      <span className="min-w-0">
        <Plural value={waiting} one="# conversation waiting for a reply" other="# conversations waiting for a reply" />
        {longest && wait && (
          <>
            {" · "}
            <Link to={href({}, longest.id)} className={LINK}>
              {t`the oldest ${wait}`}
            </Link>
          </>
        )}
      </span>
      {breached > 0 && (
        <Link to={href({ sla_state: "breached" })} className={`${LINK} text-late`}>
          {n.format(breached)} <Trans>past</Trans>
        </Link>
      )}
      {soon > 0 && (
        <Link to={href({ sla_state: "due_soon" })} className={`${LINK} text-warn`}>
          {n.format(soon)} <Trans>due soon</Trans>
        </Link>
      )}
      {unassigned > 0 && (
        <Link to={href({ assignee: "unassigned" })} className={LINK}>
          {n.format(unassigned)} <Trans>unassigned</Trans>
        </Link>
      )}
    </footer>
  )
}
