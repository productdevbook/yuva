import { useLingui } from "@lingui/react/macro"

import { attrValue } from "@/features/contact/entries"
import { byPosition, isSet, useFieldFormat } from "@/features/fields/value"
import type { Contact } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { useCustomFields, useInboxes } from "@/lib/workspace"

export type Mark = "same" | "add" | "keep" | "take" | "empty"

export type ValueRow = {
  key: string
  label: string
  keep: string[]
  gone: string[]
  mark: Mark
  mono?: boolean
  pick?: string
}

function single(key: string, label: string, keep: string | undefined, gone: string | undefined, pick: string) {
  const mark: Mark = !gone ? "empty" : !keep ? "take" : keep === gone ? "same" : "keep"
  const row: ValueRow = { key, label, keep: keep ? [keep] : [], gone: gone ? [gone] : [], mark }
  return mark === "keep" ? { ...row, pick } : row
}

function many(key: string, label: string, keep: string[], gone: string[], mono = false): ValueRow {
  const adds = gone.some((v) => !keep.includes(v))
  return { key, label, keep, gone, mark: gone.length === 0 ? "empty" : adds ? "add" : "same", mono }
}

function title(k: string) {
  return k.charAt(0).toUpperCase() + k.slice(1).replace(/[_-]+/g, " ")
}

export function useMergeRows(keep: Contact, gone: Contact) {
  const { t } = useLingui()
  const language = useLanguageName()
  const format = useFieldFormat()
  const inboxes = useInboxes().data
  const fields = [...(useCustomFields("contact").data ?? [])].sort(byPosition)
  const ids = (c: Contact) =>
    c.external_ids.map((x) => `${inboxes?.find((i) => i.id === x.inbox_id)?.name ?? t`User id`}: ${x.external_id}`)
  const base: ValueRow[] = [
    single("name", t`Name`, keep.name || undefined, gone.name || undefined, "name"),
    many("emails", t`E-mail`, keep.emails, gone.emails),
    many("ids", t`User id`, ids(keep), ids(gone), true),
    single(
      "locale",
      t`Language`,
      keep.locale ? language(keep.locale) : undefined,
      gone.locale ? language(gone.locale) : undefined,
      "locale"
    ),
  ]
  const keys = [...new Set([...Object.keys(keep.attributes ?? {}), ...Object.keys(gone.attributes ?? {})])]
  const known = new Map(fields.map((f) => [f.key, f]))
  const ordered = [
    ...fields.map((f) => f.key).filter((k) => keys.includes(k)),
    ...keys.filter((k) => !known.has(k)).toSorted(),
  ]
  const shown = (key: string, v: unknown) => {
    if (!isSet(v)) return undefined
    const f = known.get(key)
    return f ? format(f, v) : attrValue(v)
  }
  const attributes = ordered.map((k) =>
    single(
      `attr:${k}`,
      known.get(k)?.name ?? title(k),
      shown(k, keep.attributes?.[k]),
      shown(k, gone.attributes?.[k]),
      `attributes.${k}`
    )
  )
  const both = base.filter((r) => r.keep.length > 0 || r.gone.length > 0)
  return {
    common: [...both, ...attributes.filter((r) => r.mark === "same")],
    conflicts: attributes.filter((r) => r.mark === "keep"),
    single: attributes.filter((r) => r.mark === "take" || r.mark === "empty"),
    struck: [...base, ...attributes].filter((r) => r.mark === "keep").length,
  }
}
