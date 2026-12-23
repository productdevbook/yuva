import { Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import type { InboxAddress } from "@/features/inbox/address"
import { useListCounts } from "@/features/inbox/queries"
import type { ConversationListItem } from "@/lib/api"
import { formatDuration, formatWait } from "@/lib/format"
import { slaState, useMinute } from "@/lib/sla"
import { useContactName } from "@/lib/source"
import { cn } from "@/lib/utils"
import { useChannelMap, useSlaPolicies } from "@/lib/workspace"

function Cell({
  to,
  tone,
  value,
  text,
  short,
}: {
  to: string
  tone?: "late" | "warn"
  value: React.ReactNode
  text: React.ReactNode
  short: React.ReactNode
}) {
  return (
    <Link
      to={to}
      className="flex min-w-0 flex-col px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset @max-3xl:min-w-10 @max-3xl:shrink-0 @max-3xl:flex-row @max-3xl:items-baseline @max-3xl:gap-1 @max-3xl:px-0 @max-3xl:py-2.5 @max-3xl:hover:bg-transparent"
    >
      <span
        className={cn(
          "flex items-center gap-1.5 text-xl leading-snug font-medium tabular-nums @max-3xl:text-sm",
          tone === "late" ? "text-late" : tone === "warn" ? "text-warn" : "text-foreground"
        )}
      >
        {tone === "late" && <AlarmClockIcon aria-hidden className="size-4 @max-3xl:size-3.5" />}
        {value}
      </span>
      <span className="truncate text-[13px] text-muted-foreground @max-3xl:hidden">{text}</span>
      <span className="truncate text-[13px] text-muted-foreground @3xl:hidden">{short}</span>
    </Link>
  )
}

export function QueueStats({ address, rows }: { address: InboxAddress; rows: ConversationListItem[] }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const policies = useSlaPolicies().data
  const channels = useChannelMap()
  const contactName = useContactName()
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
  const soon = rows.filter((c) => state(c) === "due_soon")
  const nearest = soon.reduce<number | undefined>((min, c) => {
    const at = Date.parse(c.sla?.due_at ?? "")
    return Number.isNaN(at) ? min : Math.min(min ?? at, at)
  }, undefined)
  const unassigned = counts?.unassigned ?? rows.filter((c) => !c.assignee_id).length
  const queued = rows.filter((c) => !c.assignee_id && c.assign_waiting_since).length
  const longest = rows
    .filter((c) => c.waiting_since)
    .reduce<ConversationListItem | undefined>(
      (a, c) => (!a || Date.parse(c.waiting_since!) < Date.parse(a.waiting_since!) ? c : a),
      undefined
    )
  const left = nearest !== undefined ? formatDuration(Math.max(60, (nearest - now) / 1000), i18n.locale) : ""
  const who = longest
    ? contactName(longest, channels.get(longest.channel_id ?? ""), longest.contact.name, longest.contact.email)
    : ""
  const n = new Intl.NumberFormat(i18n.locale)
  return (
    <div
      role="group"
      aria-label={t`State of the queue`}
      className="grid grid-cols-4 overflow-hidden rounded-lg border bg-background @3xl:divide-x @max-3xl:flex @max-3xl:gap-4 @max-3xl:overflow-x-auto @max-3xl:px-4 @max-3xl:[scrollbar-width:none] max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:bg-band rtl:divide-x-reverse"
    >
      <Cell
        to={href({ sla_state: "breached" })}
        tone={breached ? "late" : undefined}
        value={n.format(breached)}
        text={<Trans>Past their SLA</Trans>}
        short={<Trans>past</Trans>}
      />
      <Cell
        to={href({ sla_state: "due_soon" })}
        tone={soon.length ? "warn" : undefined}
        value={n.format(soon.length)}
        text={left ? t`Due soon, the nearest in ${left}` : t`Due soon`}
        short={<Trans>due soon</Trans>}
      />
      <Cell
        to={href({ assignee: "unassigned" })}
        value={n.format(unassigned)}
        text={
          <>
            <Trans>Unassigned</Trans>
            {queued > 0 && (
              <>
                {" · "}
                <span className="font-medium text-primary">{t`${queued} waiting for assignment`}</span>
              </>
            )}
          </>
        }
        short={<Trans>unassigned</Trans>}
      />
      {longest?.waiting_since ? (
        <Cell
          to={href({}, longest.id)}
          value={formatWait(Math.max(60, (now - Date.parse(longest.waiting_since)) / 1000), i18n.locale)}
          text={t`Waiting longest: ${who}`}
          short={<Trans>longest wait</Trans>}
        />
      ) : (
        <span className="@max-3xl:hidden" />
      )}
    </div>
  )
}
