import { useLingui } from "@lingui/react/macro"

import { Checkbox } from "@/components/ui/checkbox"
import type { Pick } from "@/hooks/use-row-pick"
import { cn } from "@/lib/utils"

export function RowMark({
  pick,
  name,
  title,
  className,
  children,
}: {
  pick?: Pick
  name?: string
  title?: string
  className?: string
  children?: React.ReactNode
}) {
  const { t } = useLingui()
  return (
    <span className={cn("relative grid shrink-0 place-items-center", className)} title={title}>
      {children && (
        <span
          className={cn(
            "grid place-items-center",
            pick && "group-has-focus-visible/row:invisible pointer-fine:group-hover/row:invisible",
            pick?.selecting && "invisible"
          )}
        >
          {children}
        </span>
      )}
      {pick && (
        <span
          className={cn(
            "absolute inset-0 grid place-items-center opacity-0 group-has-focus-visible/row:opacity-100 pointer-fine:group-hover/row:opacity-100",
            pick.selecting ? "opacity-100" : "pointer-coarse:pointer-events-none"
          )}
        >
          <Checkbox
            tone="ink"
            checked={pick.checked}
            onCheckedChange={(_, d) => pick.onToggle("shiftKey" in d.event && !!d.event.shiftKey)}
            aria-label={t`Select ${name}`}
            data-testid="row-check"
          />
        </span>
      )}
    </span>
  )
}
