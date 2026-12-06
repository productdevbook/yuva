import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Stats } from "@/components/Stats"
import { GROWTH_WINDOWS, useGrowth } from "@/features/broadcasts/listQueries"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import type { MailingList } from "@/lib/api"

type Metric = "new" | "confirmed" | "unsubscribed"

export function Growth({ list }: { list: MailingList }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const [days, setDays] = useState(GROWTH_WINDOWS[0])
  const [picked, setPicked] = useState<Metric>("new")
  const growth = useGrowth(list.id, days)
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
      <p className="text-sm text-muted-foreground">
        <Trans>
          New counts every subscription that day, confirmed or not. The confirmation rate is the share of people asked
          to confirm who did.
        </Trans>
      </p>
    </>
  )
}
