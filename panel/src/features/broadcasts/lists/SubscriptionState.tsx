import { Pill, type PillTone } from "@/components/Pill"
import type { SubscriptionState as State } from "@/lib/api"
import { useEnumText } from "@/lib/enums"

const TONE: Record<State, PillTone> = {
  subscribed: "good",
  pending: "warn",
  unsubscribed: "neutral",
}

export function SubscriptionState({ state }: { state: State }) {
  const text = useEnumText()
  return <Pill tone={TONE[state]}>{text.subscription[state]}</Pill>
}
