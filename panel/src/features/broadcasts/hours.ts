import type { BroadcastSendWindow } from "@/lib/api"
import { windowMinutes } from "@/lib/zones"

const MIN_WINDOW = 30
export const END_OF_DAY = "24:00"

export type HoursText = { on: boolean; start: string; end: string }

export function hoursOf(w: BroadcastSendWindow | undefined): HoursText {
  return { on: !!w, start: w?.start ?? "05:00", end: w?.end ?? "12:00" }
}

export function hoursInvalid(h: HoursText) {
  return h.on && windowMinutes(h.start, h.end) < MIN_WINDOW
}

export function windowOf(h: HoursText): BroadcastSendWindow | null {
  return h.on && !hoursInvalid(h) ? { start: h.start, end: h.end } : null
}
