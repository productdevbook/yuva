import { Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function ReturnedMark({ icon, className }: { icon?: boolean; className?: string }) {
  const { t } = useLingui()
  if (icon) return <AlarmClockIcon className={cn("size-3 shrink-0", className)} aria-label={t`Back from snooze`} />
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 text-xs leading-5 font-normal whitespace-nowrap text-muted-foreground",
        className
      )}
    >
      <AlarmClockIcon aria-hidden className="size-3" />
      <Trans>Back from snooze</Trans>
    </span>
  )
}
