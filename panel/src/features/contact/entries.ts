import { byPosition } from "@/features/fields/value"
import type { Contact } from "@/lib/api"
import { useCustomFields } from "@/lib/workspace"

export function attrValue(v: unknown) {
  if (v === null || v === undefined) return "—"
  return typeof v === "object" ? JSON.stringify(v) : String(v)
}

function label(k: string) {
  return k.charAt(0).toUpperCase() + k.slice(1).replace(/[_-]+/g, " ")
}

export function useContactEntries(contact: Contact) {
  const fields = (useCustomFields("contact").data ?? []).toSorted(byPosition)
  const known = new Set(fields.map((f) => f.key))
  const others = Object.entries(contact.attributes ?? {})
    .filter(([k]) => !known.has(k))
    .map(([k, v]) => ({ key: k, label: label(k), value: attrValue(v) }))
  return { fields, others }
}
