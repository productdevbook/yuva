import { Trans, useLingui } from "@lingui/react/macro"
import { useQueries } from "@tanstack/react-query"

import { ChartBlock } from "@/components/ChartBlock"
import { Box } from "@/features/broadcasts/Box"
import { growthQuery } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import type { MailingList } from "@/lib/api"
import { useSession } from "@/lib/session"

export function ListsMonth({ lists }: { lists: MailingList[] }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const { workspaceId: ws } = useSession()
  const growth = useQueries({ queries: lists.map((l) => growthQuery(ws, l.id, 30)) })
  if (lists.length === 0 || growth.some((g) => !g.data)) return null
  const byDay = new Map<string, number>()
  let fresh = 0
  let confirmed = 0
  let left = 0
  for (const g of growth)
    for (const d of g.data?.days ?? []) {
      byDay.set(d.date, (byDay.get(d.date) ?? 0) + d.new)
      fresh += d.new
      confirmed += d.confirmed
      left += d.unsubscribed
    }
  const pending = lists.reduce((n, l) => n + l.counts.pending, 0)
  const days = [...byDay.keys()].toSorted()
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", timeZone: "UTC" })
  const span = days.length > 0 ? `${day.format(new Date(days[0]))} – ${day.format(new Date(days.at(-1)!))}` : ""
  const figures: [string, number][] = [
    [t`new subscriptions`, fresh],
    [t`confirmed their address`, confirmed],
    [t`waiting to confirm`, pending],
    [t`unsubscribed`, left],
  ]
  return (
    <Box
      title={<Trans>Last 30 days</Trans>}
      note={span}
      foot={
        <p>
          <Trans>
            New counts every subscription made that day, confirmed or not. The confirmation rate is the share of people
            asked to confirm who did.
          </Trans>
        </p>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <ul className="flex flex-wrap gap-x-10 gap-y-3">
          {figures.map(([label, n]) => (
            <li key={label} className="flex flex-col">
              <span className="text-2xl font-medium tabular-nums">{num(n)}</span>
              <span className="text-xs text-muted-foreground">{label}</span>
            </li>
          ))}
        </ul>
        <ChartBlock
          title={t`New subscriptions a day`}
          rows={days.map((at) => ({ at, n: byDay.get(at) ?? 0 }))}
          series={[{ key: "n", label: t`New`, color: "var(--chart-1)" }]}
          name={(at) => day.format(new Date(at))}
          format={num}
          bars
        />
      </div>
    </Box>
  )
}
