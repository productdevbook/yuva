import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Broadcast } from "@/lib/api"
import { browserZone, localParts, localToInstant, zonedDateTime, zoneLabel } from "@/lib/zones"

export const MAX_DAYS = 90

export function useSendAt(b: Broadcast) {
  const { i18n } = useLingui()
  const [mode, setMode] = useState<"now" | "later">("now")
  const [now] = useState(() => Date.now())
  const zone = b.timezone
  const soon = () => localParts(zone, new Date(now + 60 * 60_000))
  const [date, setDate] = useState(() => soon().date)
  const [time, setTime] = useState(() => soon().time)
  const local = `${date}T${time}`
  const picked = mode === "later" && date && time ? localToInstant(local, zone) : null
  const ms = picked?.getTime() ?? NaN
  const valid = mode === "now" || (ms > now && ms < now + MAX_DAYS * 86_400_000)
  const at = valid ? picked : null
  return {
    mode,
    setMode,
    now,
    date,
    setDate,
    time,
    setTime,
    valid,
    at,
    local: at ? local : undefined,
    when: at ? `${zonedDateTime(at.toISOString(), zone, i18n.locale)} ${zoneLabel(zone, at, i18n.locale)}` : "",
    mine: browserZone(),
  }
}

export type SendAt = ReturnType<typeof useSendAt>
