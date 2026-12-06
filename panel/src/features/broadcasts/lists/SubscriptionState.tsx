import { CircleCheckIcon, CircleMinusIcon, ClockIcon } from "lucide-react"

import type { SubscriptionState as State } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { cn } from "@/lib/utils"

const LOOK = {
  subscribed: [CircleCheckIcon, "text-good"],
  pending: [ClockIcon, "text-warn"],
  unsubscribed: [CircleMinusIcon, "text-muted-foreground"],
} as const

export function SubscriptionState({ state }: { state: State }) {
  const text = useEnumText()
  const [Icon, tone] = LOOK[state]
  return (
    <span className={cn("flex items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0", tone)}>
      <Icon />
      {text.subscription[state]}
    </span>
  )
}
