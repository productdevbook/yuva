import { useLingui } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"

import { formatDuration, formatWait } from "@/lib/format"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"

export function Wait({ since, className }: { since: string; className?: string }) {
  const { t, i18n } = useLingui()
  const seconds = Math.max(60, (useMinute() - Date.parse(since)) / 1000)
  const late = seconds >= 6 * 3600
  const spoken = formatDuration(seconds, i18n.locale)
  return (
    <time
      dateTime={since}
      title={t`Waiting for ${spoken}`}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums",
        late ? "text-late" : seconds >= 2 * 3600 ? "text-warn" : "text-muted-foreground",
        className
      )}
    >
      {late && <ClockIcon aria-hidden className="size-3" />}
      {formatWait(seconds, i18n.locale)}
    </time>
  )
}
