import { useCallback, useEffect, useRef, useState } from "react"

import { useUpdateBroadcast } from "@/features/broadcasts/broadcastQueries"
import { hoursOf } from "@/features/broadcasts/hours"
import { hasPace, paceTextOf } from "@/features/broadcasts/pace"
import { delayTextOf, type TriggerDraft } from "@/features/broadcasts/trigger"
import type { Broadcast, BroadcastTranslation, BroadcastUpdate } from "@/lib/api"

export function draftOf(b: Broadcast) {
  return {
    name: b.name,
    subject: b.subject,
    preheader: b.preheader,
    translations: b.translations ?? {},
    channel_id: b.channel_id ?? "",
    design_id: b.design_id ?? "",
    audience: b.audience,
    basis: b.trigger?.basis ?? ("service" as const),
    trigger: {
      event: b.trigger?.event ?? "contact_identified",
      list_id: b.trigger?.list_id,
      condition: b.trigger?.condition,
    } as TriggerDraft,
    delay: delayTextOf(b.trigger?.delay_minutes ?? 0),
    click_tracking: b.click_tracking,
    utm: b.utm,
    utm_campaign: b.utm_campaign,
    pace_on: hasPace(b.pace),
    pace: paceTextOf(b.pace),
    timezone: b.timezone,
    hours: hoursOf(b.send_window),
  }
}

export type Draft = ReturnType<typeof draftOf>

export function cleanTranslations(all: Record<string, BroadcastTranslation>) {
  const out: Record<string, BroadcastTranslation> = {}
  for (const [tag, x] of Object.entries(all)) {
    const entry: BroadcastTranslation = {}
    if (x.subject) entry.subject = x.subject
    if (x.preheader) entry.preheader = x.preheader
    if (entry.subject || entry.preheader) out[tag] = entry
  }
  return out
}

export function useDraftSave(id: string) {
  const update = useUpdateBroadcast(id)
  const pending = useRef<BroadcastUpdate>({})
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [waiting, setWaiting] = useState(false)
  const sent = useRef<Promise<unknown>>(Promise.resolve())
  const { mutateAsync } = update
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const body = pending.current
    pending.current = {}
    setWaiting(false)
    if (Object.keys(body).length > 0) {
      sent.current = mutateAsync(body)
      sent.current.catch(() => {})
    }
    return sent.current
  }, [mutateAsync])
  const save = useCallback(
    (patch: BroadcastUpdate, delay = 700) => {
      if (Object.keys(patch).length === 0) return
      pending.current = {
        ...pending.current,
        ...patch,
        ...(patch.trigger ? { trigger: { ...pending.current.trigger, ...patch.trigger } } : {}),
      }
      setWaiting(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), delay)
    },
    [flush]
  )
  useEffect(() => () => void flush(), [flush])
  return { save, flush, saving: waiting || update.isPending, error: update.error }
}

export type DraftField =
  | "name"
  | "channel"
  | "event"
  | "basis"
  | "lists"
  | "delay"
  | "audience"
  | "content"
  | "clicks"
  | "utm"
  | "pace"
  | "hours"

const LIVE: DraftField[] = ["delay", "clicks", "pace", "hours"]
const PAUSED: DraftField[] = [...LIVE, "audience", "content"]

export function openFields(b: Broadcast): (f: DraftField) => boolean {
  if (b.state === "draft") return () => true
  const open = b.state === "paused" ? PAUSED : LIVE
  return (f) => open.includes(f)
}
