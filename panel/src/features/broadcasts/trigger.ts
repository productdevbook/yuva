import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"

import { useConditionText } from "@/features/broadcasts/audience"
import { useLists } from "@/features/broadcasts/listQueries"
import type { Broadcast, BroadcastCondition, BroadcastTriggerEvent } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

export type TriggerDraft = { event: BroadcastTriggerEvent; list_id?: string; condition?: BroadcastCondition }

export type DelayUnit = "minutes" | "hours" | "days"
export type DelayText = { value: string; unit: DelayUnit }

const MAX_DELAY = 525_600
const PER: Record<DelayUnit, number> = { minutes: 1, hours: 60, days: 1440 }

export function delayTextOf(minutes: number): DelayText {
  if (minutes > 0 && minutes % PER.days === 0) return { value: String(minutes / PER.days), unit: "days" }
  if (minutes > 0 && minutes % PER.hours === 0) return { value: String(minutes / PER.hours), unit: "hours" }
  return { value: String(minutes), unit: "minutes" }
}

export function delayMinutes(d: DelayText) {
  if (!/^\d{1,6}$/.test(d.value.trim())) return null
  const n = Number(d.value) * PER[d.unit]
  return n <= MAX_DELAY ? n : null
}

export function sentenceCase(s: string, locale: string) {
  return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1)
}

export function useListNames(inboxId: string) {
  const { t } = useLingui()
  const open = useLists(inboxId, false)
  const archived = useLists(inboxId, true)
  const names = new Map(
    [...(open.data?.pages ?? []), ...(archived.data?.pages ?? [])].flatMap((p) => p.items).map((l) => [l.id, l.name])
  )
  const pending = open.isPending || archived.isPending
  return (id: string | undefined) => (id ? (names.get(id) ?? (pending ? "…" : t`a deleted list`)) : "…")
}

export function useTriggerSentence(b: Pick<Broadcast, "inbox_id" | "trigger">) {
  const { t } = useLingui()
  const inbox = useInboxes().data?.find((i) => i.id === b.inbox_id)?.name ?? ""
  const listName = useListNames(b.inbox_id)
  const conditionText = useConditionText()
  const minutes = b.trigger?.delay_minutes ?? 0
  const event = b.trigger?.event ?? "contact_identified"
  const list = listName(b.trigger?.list_id)
  const match = b.trigger?.condition ? conditionText(b.trigger.condition) : "…"
  if (event === "subscribed") {
    if (minutes === 0) return t`when someone confirms ${list}`
    if (minutes % PER.days === 0)
      return plural(minutes / PER.days, {
        one: `# day after someone confirms ${list}`,
        other: `# days after someone confirms ${list}`,
      })
    if (minutes % PER.hours === 0)
      return plural(minutes / PER.hours, {
        one: `# hour after someone confirms ${list}`,
        other: `# hours after someone confirms ${list}`,
      })
    return plural(minutes, {
      one: `# minute after someone confirms ${list}`,
      other: `# minutes after someone confirms ${list}`,
    })
  }
  if (event === "attribute_changed") {
    if (minutes === 0) return t`when someone starts to match ${match}`
    if (minutes % PER.days === 0)
      return plural(minutes / PER.days, {
        one: `# day after someone starts to match ${match}`,
        other: `# days after someone starts to match ${match}`,
      })
    if (minutes % PER.hours === 0)
      return plural(minutes / PER.hours, {
        one: `# hour after someone starts to match ${match}`,
        other: `# hours after someone starts to match ${match}`,
      })
    return plural(minutes, {
      one: `# minute after someone starts to match ${match}`,
      other: `# minutes after someone starts to match ${match}`,
    })
  }
  if (minutes === 0) return t`when someone first signs in to ${inbox}`
  if (minutes % PER.days === 0) {
    const n = minutes / PER.days
    return plural(n, {
      one: `# day after someone first signs in to ${inbox}`,
      other: `# days after someone first signs in to ${inbox}`,
    })
  }
  if (minutes % PER.hours === 0) {
    const n = minutes / PER.hours
    return plural(n, {
      one: `# hour after someone first signs in to ${inbox}`,
      other: `# hours after someone first signs in to ${inbox}`,
    })
  }
  return plural(minutes, {
    one: `# minute after someone first signs in to ${inbox}`,
    other: `# minutes after someone first signs in to ${inbox}`,
  })
}

export function useEventNames(): Record<BroadcastTriggerEvent, string> {
  const { t } = useLingui()
  return {
    contact_identified: t`Someone first signs in`,
    subscribed: t`Someone confirms a subscription to a list`,
    attribute_changed: t`Someone starts to match a condition`,
  }
}
