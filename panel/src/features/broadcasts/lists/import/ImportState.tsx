import { useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, CircleCheckIcon, CircleXIcon, ClockIcon, LoaderIcon } from "lucide-react"

import { useImportText } from "@/features/broadcasts/lists/import/importText"
import type { ListImportState } from "@/lib/api"
import { cn } from "@/lib/utils"

const LOOK = {
  validating: [LoaderIcon, "text-muted-foreground"],
  ready: [ClockIcon, "text-warn"],
  importing: [LoaderIcon, "text-muted-foreground"],
  done: [CircleCheckIcon, "text-good"],
  failed: [CircleAlertIcon, "text-late"],
  cancelled: [CircleXIcon, "text-muted-foreground"],
} as const

export function ImportState({ state }: { state: ListImportState }) {
  const text = useImportText()
  const [Icon, tone] = LOOK[state]
  return (
    <span className={cn("flex items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0", tone)}>
      <Icon />
      {text.state[state]}
    </span>
  )
}

export function Steps({ step }: { step: 1 | 2 | 3 | 4 }) {
  const { t } = useLingui()
  return (
    <ol aria-label={t`Import steps`} className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {[t`File and consent`, t`Columns`, t`Review`, t`Import`].map((label, i) => (
        <li
          key={label}
          aria-current={step === i + 1 ? "step" : undefined}
          className={step === i + 1 ? "font-medium" : "text-muted-foreground"}
        >
          {i + 1}. {label}
        </li>
      ))}
    </ol>
  )
}
