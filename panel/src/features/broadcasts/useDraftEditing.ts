import { useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"

import { audienceComplete, audienceInput, conditionValid, useGoneTagRules } from "@/features/broadcasts/audience"
import { cleanTranslations, draftOf, openFields, useDraftSave, type Draft } from "@/features/broadcasts/draft"
import { useLists } from "@/features/broadcasts/listQueries"
import { delayMinutes, type DelayText, type TriggerDraft } from "@/features/broadcasts/trigger"
import type { Broadcast, BroadcastAudience, BroadcastBasis, BroadcastUpdate } from "@/lib/api"
import { useUnsaved } from "@/lib/unsaved"

export function useDraftEditing(b: Broadcast, readOnly: boolean) {
  const { t } = useLingui()
  const triggered = b.kind === "triggered"
  const draft = b.state === "draft"
  const open = openFields(b)
  const [d, setD] = useState(() => draftOf(b))
  const auto = useDraftSave(b.id)
  const lists = useLists(b.inbox_id, false)
  const listNames = new Map((lists.data?.pages.flatMap((p) => p.items) ?? []).map((l) => [l.id, l.name]))
  const remembered = useRef<Pick<TriggerDraft, "list_id" | "condition">>({
    list_id: b.trigger?.list_id,
    condition: b.trigger?.condition,
  })

  const goneIn = useGoneTagRules(!readOnly && open("audience"))
  const goneTags = goneIn(d.audience.rules)

  const set = (patch: Partial<Draft>, save: BroadcastUpdate = {}, delay?: number) => {
    setD((x) => ({ ...x, ...patch }))
    if (!readOnly) auto.save(save, delay)
  }
  const setWho = (basis: BroadcastBasis, audience: BroadcastAudience) => {
    if (goneIn(audience.rules).length > 0) return set({ basis, audience })
    const chosen = audience.list_ids.length
    const complete = basis === "service" ? chosen === 0 : chosen >= 1
    const body = { audience: audienceInput(audience) }
    set({ basis, audience }, !draft ? body : complete ? { ...body, trigger: { basis } } : {})
  }
  const setAudience = (audience: BroadcastAudience) =>
    triggered
      ? setWho(d.basis, audience)
      : set({ audience }, goneIn(audience.rules).length > 0 ? {} : { audience: audienceInput(audience) })
  const setBasis = (basis: BroadcastBasis) =>
    setWho(basis, basis === "service" ? { ...d.audience, list_ids: [] } : d.audience)

  const setTrigger = (next: TriggerDraft) => {
    const { event } = next
    const kept = remembered.current
    if (next.list_id) kept.list_id = next.list_id
    if (next.condition) kept.condition = next.condition
    const switched = event !== d.trigger.event
    const oldList = kept.list_id && listNames.has(kept.list_id) ? kept.list_id : undefined
    const list_id = switched && !(next.list_id && listNames.has(next.list_id)) ? oldList : next.list_id
    const oldCondition = kept.condition && conditionValid(kept.condition) ? kept.condition : undefined
    const condition = switched && !next.condition ? oldCondition : next.condition
    if (event === "subscribed") set({ trigger: { event, list_id } }, list_id ? { trigger: { event, list_id } } : {})
    else if (event === "attribute_changed")
      set(
        { trigger: { event, condition } },
        condition && conditionValid(condition) ? { trigger: { event, condition, backfill_days: 0 } } : {}
      )
    else set({ trigger: { event } }, { trigger: { event } })
  }
  const setDelay = (delay: DelayText) => {
    const minutes = delayMinutes(delay)
    set({ delay }, minutes === null ? {} : { trigger: { delay_minutes: minutes } })
  }
  const setText = (version: string | null, field: "subject" | "preheader", value: string) => {
    if (!version) return set({ [field]: value }, { [field]: value })
    const translations = { ...d.translations, [version]: { ...d.translations[version], [field]: value } }
    set({ translations }, { translations: cleanTranslations(translations) })
  }

  const noCondition =
    d.trigger.event === "attribute_changed" && !(d.trigger.condition && conditionValid(d.trigger.condition))
  const incomplete = !readOnly && (!audienceComplete(d.audience) || (triggered && noCondition))
  const heldBack =
    goneTags.length > 0 &&
    (JSON.stringify(audienceInput(d.audience)) !== JSON.stringify(audienceInput(b.audience)) ||
      (triggered && d.basis !== b.trigger?.basis))
  useUnsaved(incomplete || heldBack)

  const held =
    !draft || !triggered
      ? null
      : d.trigger.event === "subscribed" && !d.trigger.list_id
        ? t`Pick a list to save the trigger`
        : noCondition
          ? t`Complete the condition to save the trigger`
          : d.basis === "marketing" && d.audience.list_ids.length === 0
            ? t`Pick a list under Who gets it to save`
            : null

  return {
    b,
    d,
    set,
    setAudience,
    setBasis,
    setTrigger,
    setDelay,
    setText,
    held,
    incomplete,
    goneTags,
    auto,
    listNames,
    locked: (f: Parameters<typeof open>[0]) => readOnly || !open(f),
  }
}

export type Editing = ReturnType<typeof useDraftEditing>
