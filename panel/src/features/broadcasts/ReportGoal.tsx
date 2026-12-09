import { Trans, useLingui } from "@lingui/react/macro"

import { DataTable, type Column } from "@/components/DataTable"
import { GoalPicker } from "@/features/broadcasts/GoalPicker"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { Part } from "@/features/broadcasts/ReportParts"
import type { Broadcast, BroadcastReport } from "@/lib/api"
import { formatDate } from "@/lib/format"

type ListRow = NonNullable<BroadcastReport["lists"]>[number]

export function ByList({ report }: { report: BroadcastReport }) {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const rows = report.lists ?? []
  if (rows.length === 0) return null
  const share = (key: "bounced" | "unsubscribed" | "replied" | "clicked", head: string, from?: "sm" | "md") => ({
    key,
    head,
    from,
    cell: (l: ListRow) => (
      <>
        {num(l.counts[key])}
        {l.counts.sent > 0 && l.counts[key] > 0 && (
          <span className="ms-2 text-muted-foreground">{percent(l.rates[key])}</span>
        )}
      </>
    ),
  })
  const columns: Column<ListRow>[] = [
    {
      key: "list",
      head: t`List`,
      text: true,
      cell: (l) => l.list?.name ?? <span className="text-muted-foreground">{t`Deleted lists`}</span>,
    },
    { key: "sent", head: t`Sent`, cell: (l) => num(l.counts.sent) },
    share("replied", t`Replied`),
    share("clicked", t`Clicked`, "sm"),
    share("unsubscribed", t`Unsubscribed`, "md"),
    share("bounced", t`Bounced`, "md"),
  ]
  return (
    <Part
      title={<Trans>By list</Trans>}
      text={
        <Trans>
          Someone on more than one list counts under the first list of the broadcast, so the rows add up to the total.
        </Trans>
      }
    >
      <DataTable label={t`Figures by list`} columns={columns} rows={rows} rowKey={(l) => l.list?.id ?? "deleted"} />
    </Part>
  )
}

export function GoalReached({ b, report }: { b: Broadcast; report: BroadcastReport }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const goal = report.goal
  if (!b.utm) return null
  const from = goal ? formatDate(goal.from, i18n.locale) : ""
  const to = goal ? formatDate(goal.to, i18n.locale) : ""
  return (
    <Part
      title={<Trans>Goal</Trans>}
      text={
        goal ? (
          <Trans>
            Visits from this campaign’s links, from {from} to {to}, counted by Analytics without cookies. Analytics does
            not link a visit to a person, so these are visits, not recipients.
          </Trans>
        ) : (
          <Trans>Pick a goal to see how many visits from this campaign’s links reached it.</Trans>
        )
      }
    >
      <div className="flex flex-col gap-4 p-4">
        {goal && (
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">{goal.name}</dt>
              <dd className="text-xl font-medium tabular-nums">{num(goal.reached)}</dd>
              <dd className="text-xs text-muted-foreground">
                <Trans>visits that reached the goal</Trans>
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                <Trans>Visits</Trans>
              </dt>
              <dd className="text-xl font-medium tabular-nums">{num(goal.visits)}</dd>
              <dd className="text-xs text-muted-foreground">{goal.property_name}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">
                <Trans>Share</Trans>
              </dt>
              <dd className="text-xl font-medium tabular-nums">{percent(goal.conversion_rate)}</dd>
            </div>
          </dl>
        )}
        <GoalPicker b={b} propertyId={goal?.property_id} />
      </div>
    </Part>
  )
}
