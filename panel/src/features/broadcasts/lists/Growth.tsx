import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Stats } from "@/components/Stats"
import { GROWTH_WINDOWS, useGrowth } from "@/features/broadcasts/listQueries"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { Box } from "@/features/broadcasts/Box"
import type { MailingList } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

type Metric = "new" | "confirmed" | "unsubscribed"

export function Growth({ list }: { list: MailingList }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const [days, setDays] = useState(GROWTH_WINDOWS[0])
  const [picked, setPicked] = useState<Metric>("new")
  const growth = useGrowth(list.id, days)
  const text = useEnumText()
  const leavers = growth.data?.leavers
  const rows = growth.data?.days ?? []
  const rate = growth.data?.confirmation_rate
  const names: Record<Metric, string> = { new: t`New`, confirmed: t`Confirmed`, unsubscribed: t`Unsubscribed` }
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", timeZone: "UTC" })
  const moved = rows.some((d) => d.new + d.confirmed + d.unsubscribed > 0)
  if (growth.error && !growth.data) return <ErrorAlert error={growth.error} onRetry={() => void growth.refetch()} />
  return (
    <>
      <Stats
        loading={growth.isPending}
        stats={[
          ...(Object.keys(names) as Metric[]).map((key) => ({
            key,
            label: names[key],
            value: num(rows.reduce((n, d) => n + d[key], 0)),
            onPick: () => setPicked(key),
            picked: picked === key,
          })),
          ...(rate === undefined ? [] : [{ key: "rate", label: t`Confirmed their address`, value: percent(rate) }]),
        ]}
      />
      <ChartBlock
        title={names[picked]}
        actions={
          <Choices
            size="sm"
            label={t`Days`}
            value={String(days)}
            options={GROWTH_WINDOWS.map((d) => [String(d), <Plural key={d} value={d} one="# day" other="# days" />])}
            onChange={(v) => setDays(GROWTH_WINDOWS.find((d) => String(d) === v) ?? days)}
          />
        }
        loading={growth.isPending}
        empty={<Trans>Nobody joined or left in this window.</Trans>}
        rows={moved ? rows.map((d) => ({ at: d.date, n: d[picked] })) : []}
        series={[{ key: "n", label: names[picked], color: "var(--chart-1)" }]}
        name={(at) => day.format(new Date(at))}
        format={num}
        bars
      />
      {leavers && leavers.total > 0 && (
        <Box
          title={<Trans>How they left</Trans>}
          note={<Trans>{num(leavers.total)} people have left this list</Trans>}
          foot={
            leavers.recent.count > 0 && (
              <span>
                <Trans>
                  {num(leavers.recent.count)} left in the last {days} days
                </Trans>
                {leavers.recent.top_broadcast && (
                  <>
                    {" · "}
                    <Trans>
                      {num(leavers.recent.top_broadcast.count)} of them from{" "}
                      {leavers.recent.top_broadcast.broadcast.name}
                    </Trans>
                  </>
                )}
              </span>
            )
          }
        >
          <ul className="flex flex-col divide-y">
            {leavers.by_reason.map((r) => (
              <li key={r.reason} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>{text.unsubscribeReason[r.reason]}</span>
                <span className="font-medium tabular-nums">{num(r.count)}</span>
              </li>
            ))}
          </ul>
        </Box>
      )}
      <p className="text-sm text-muted-foreground">
        <Trans>
          New counts every subscription that day, confirmed or not. The confirmation rate is the share of people asked
          to confirm who did.
        </Trans>
      </p>
    </>
  )
}
