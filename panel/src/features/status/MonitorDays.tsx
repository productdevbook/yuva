import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Skeleton } from "@/components/ui/skeleton"
import { Box } from "@/features/public/Box"
import { usePercent } from "@/features/status/DayBars"
import { useMonitorSummary } from "@/features/status/monitorQueries"
import type { StatusMonitor } from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import { cn } from "@/lib/utils"

type Bucket = components["schemas"]["StatusCheckBucket"]

function tone(b: Bucket) {
  if (b.checks === 0) return "bg-muted-foreground/15"
  if (b.failures === 0) return "bg-good/70"
  return b.failures >= b.checks ? "bg-late" : "bg-warn"
}

export function MonitorDayBars({ monitor: m, className }: { monitor: StatusMonitor; className?: string }) {
  const { t, i18n } = useLingui()
  const percent = usePercent()
  const { data } = useMonitorSummary(m.page_id, m.id, "30d")
  const day = new Intl.DateTimeFormat(i18n.locale, { dateStyle: "medium", timeZone: "UTC" })
  if (!data) return <Skeleton className={cn("h-6", className)} />
  return (
    <span
      role="img"
      aria-label={t`Daily uptime, 30 days`}
      className={cn("flex h-6 justify-end gap-0.5 overflow-hidden", className)}
    >
      {data.buckets.map((b) => {
        const said = b.checks === 0 ? t`No checks` : percent(((b.checks - b.failures) / b.checks) * 100)
        return (
          <span
            key={b.start}
            title={`${day.format(new Date(b.start))} · ${said}`}
            className={cn("min-w-0.5 flex-1 rounded-[2px]", tone(b))}
          />
        )
      })}
    </span>
  )
}

export function MonitorDays({ monitor: m }: { monitor: StatusMonitor }) {
  const percent = usePercent()
  const { data, error } = useMonitorSummary(m.page_id, m.id, "30d")
  return (
    <Box
      title={<Trans>Daily uptime</Trans>}
      side={data?.uptime !== undefined && <Trans>Last 30 days · {percent(data.uptime)}</Trans>}
      foot={<Trans>Days are UTC. Checks are kept for 30 days.</Trans>}
    >
      <div className="flex flex-col gap-2 p-4">
        <ErrorAlert error={error} />
        <MonitorDayBars monitor={m} className="h-10" />
        <span className="flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] bg-good/70" />
            <Trans>No failures</Trans>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] bg-warn" />
            <Trans>Some failed</Trans>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] bg-late" />
            <Trans>All failed</Trans>
          </span>
        </span>
      </div>
    </Box>
  )
}
