import { Trans, useLingui } from "@lingui/react/macro"

import { cn } from "@/lib/utils"

export function Helpful({ up, down, votes }: { up: number; down: number; votes?: boolean }) {
  const { t, i18n } = useLingui()
  const all = up + down
  if (all === 0)
    return (
      <span className="text-muted-foreground">
        <Trans>No votes</Trans>
      </span>
    )
  const share = up / all
  const text = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(share)
  const tone = share >= 0.8 ? "good" : share >= 0.6 ? "warn" : "late"
  return (
    <span className="inline-flex items-center justify-end gap-2" title={t`${up} yes, ${down} no`}>
      <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-full bg-muted max-lg:hidden">
        <span
          className={cn("block h-full rounded-full", { good: "bg-good", warn: "bg-warn", late: "bg-late" }[tone])}
          style={{ width: `${share * 100}%` }}
        />
      </span>
      <span className={cn("flex flex-col items-end leading-tight", tone === "late" && "text-late")}>
        {text}
        {votes && (
          <span className="text-xs text-muted-foreground">
            <Trans>{all} votes</Trans>
          </span>
        )}
      </span>
    </span>
  )
}
