import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { healthOf, rate, type ProductRow } from "@/features/overview/data"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"

const DOT = { late: "bg-late", warn: "bg-warn", good: "bg-good" }
const TEXT = { late: "text-late", warn: "text-warn", good: "text-muted-foreground" }

export function HealthNote({ row, className }: { row: ProductRow; className?: string }) {
  const { i18n } = useLingui()
  const health = healthOf(row, useMinute())
  const happy = rate(row.home) ?? 0
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(happy)
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5 text-xs", TEXT[health.tone], className)}>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT[health.tone])} />
      <span className="truncate">
        {health.reason === "status" ? (
          <Trans>The status page reports a problem</Trans>
        ) : health.reason === "sla" ? (
          <Plural
            value={row.home.open_sla_breached}
            one="# conversation is over the reply target"
            other="# conversations are over the reply target"
          />
        ) : health.reason === "waiting" ? (
          <Plural
            value={health.days}
            one="Someone has waited # day for a reply"
            other="Someone has waited # days for a reply"
          />
        ) : health.reason === "rating" ? (
          <Trans>Satisfaction fell to {percent}</Trans>
        ) : (
          <Trans>All good</Trans>
        )}
      </span>
    </span>
  )
}
