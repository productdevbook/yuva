import type { ListImport, ListImportColumnMapping, ListImportField } from "@/lib/api"

export const FIELDS: ListImportField[] = [
  "email",
  "name",
  "first_name",
  "last_name",
  "locale",
  "external_id",
  "tags",
  "attribute",
  "skip",
]

export const ATTRIBUTE_KEY = /^[A-Za-z0-9_.-]{1,64}$/

export type Mapping = { field: ListImportField; attribute: string }

export function mappingOf(i: ListImport): Mapping[] {
  return i.columns.map((c) => ({ field: c.field, attribute: c.attribute ?? "" }))
}

export function sameMapping(a: Mapping[], b: Mapping[]) {
  return a.every((m, i) => m.field === b[i]?.field && (m.field !== "attribute" || m.attribute === b[i]?.attribute))
}

export function changeColumn(map: Mapping[], index: number, patch: Partial<Mapping>): Mapping[] {
  return map.map((m, i) => {
    if (i === index) return { ...m, ...patch }
    return patch.field === "email" && m.field === "email" ? { ...m, field: "skip" } : m
  })
}

export function columnsOf(imp: ListImport, map: Mapping[]): ListImportColumnMapping[] {
  return map
    .map((m, i) => ({
      index: imp.columns[i].index,
      field: m.field,
      ...(m.field === "attribute" ? { attribute: m.attribute } : {}),
    }))
    .filter((c) => c.field !== "skip")
}
