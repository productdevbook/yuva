import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Stats } from "@/components/Stats"
import { usePercent } from "@/features/status/DayBars"
import { isOutside } from "@/features/status/monitorDraft"
import { useMonitorSummary } from "@/features/status/monitorQueries"
import type { StatusCheckRange, StatusMonitor } from "@/lib/api"
import { formatMs } from "@/lib/format"

export function Responses({ monitor: m }: { monitor: StatusMonitor }) {
  const { t, i18n } = useLingui()
  const percent = usePercent()
  const [range, setRange] = useState<StatusCheckRange>("24h")
  const { data, error, isPending } = useMonitorSummary(m.page_id, m.id, range)
  const timed = isOutside(m.kind)
  const number = new Intl.NumberFormat(i18n.locale)
  const ms = (v: number) => formatMs(v, i18n.locale)
  const at = new Intl.DateTimeFormat(
    i18n.locale,
    range === "24h"
      ? { timeStyle: "short" }
      : range === "30d"
        ? { dateStyle: "medium", timeZone: "UTC" }
        : { weekday: "short", hour: "numeric", minute: "numeric" }
  )
  const stats = data
    ? [
        ...(data.uptime === undefined ? [] : [{ key: "uptime", label: t`Uptime`, value: percent(data.uptime) }]),
        ...(data.p50_ms === undefined ? [] : [{ key: "p50", label: t`Median`, value: ms(data.p50_ms) }]),
        ...(data.p95_ms === undefined ? [] : [{ key: "p95", label: t`95th percentile`, value: ms(data.p95_ms) }]),
        { key: "failed", label: t`Failed checks`, value: number.format(data.failures) },
      ]
    : []
  return (
    <>
      <Stats stats={stats} loading={isPending} />
      <ChartBlock
        title={timed ? t`Response time` : t`Failed checks`}
        actions={
          <Choices
            label={t`Range`}
            size="sm"
            value={range}
            options={[
              ["24h", t`24 hours`],
              ["7d", t`7 days`],
              ["30d", t`30 days`],
            ]}
            onChange={setRange}
          />
        }
        loading={isPending}
        error={error && <ErrorAlert error={error} />}
        empty={t`No checks in this range yet.`}
        rows={(data?.buckets ?? []).map((b) => ({ at: b.start, p50: b.p50_ms, p95: b.p95_ms, failures: b.failures }))}
        series={
          timed
            ? [
                { key: "p50", label: t`Median`, color: "var(--chart-1)" },
                { key: "p95", label: t`95th percentile`, color: "var(--muted-foreground)", dashed: true },
              ]
            : [{ key: "failures", label: t`Failed checks`, color: "var(--chart-1)" }]
        }
        bars={!timed}
        name={(iso) => at.format(new Date(iso))}
        format={timed ? ms : (v) => number.format(v)}
        decimals={timed}
      />
    </>
  )
}
