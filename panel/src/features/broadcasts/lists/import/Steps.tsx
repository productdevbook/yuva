import { useLingui } from "@lingui/react/macro"
import { CheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function Steps({ at }: { at: number }) {
  const { t } = useLingui()
  const steps = [t`File and consent`, t`Columns`, t`Review`, t`Import`]
  return (
    <ol aria-label={t`Steps`} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {steps.map((name, i) => {
        const done = i < at || at === steps.length
        const here = i === at
        return (
          <li key={name} aria-current={here ? "step" : undefined} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="h-px w-6 bg-border max-sm:hidden" />}
            <span
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border text-xs font-medium",
                done && "border-good bg-good text-background",
                here && "border-primary bg-primary text-primary-foreground"
              )}
            >
              {done ? <CheckIcon className="size-3" /> : i + 1}
            </span>
            <span className={cn(here ? "font-medium" : !done && "text-muted-foreground")}>{name}</span>
          </li>
        )
      })}
    </ol>
  )
}
