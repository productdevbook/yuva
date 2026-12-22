import { useLingui } from "@lingui/react/macro"

import { formatDate } from "@/lib/format"
import type { CustomField } from "@/lib/api"

export type FieldValue = string | number | boolean

export function isSet(v: unknown): v is FieldValue {
  return v !== undefined && v !== null && v !== ""
}

export function useFieldFormat() {
  const { t, i18n } = useLingui()
  return (f: CustomField, v: unknown): string => {
    if (!isSet(v)) return "—"
    if (f.type === "checkbox") return v === true ? t`Yes` : t`No`
    if (f.type === "number" && typeof v === "number") return new Intl.NumberFormat(i18n.locale).format(v)
    if (f.type === "date" && typeof v === "string") return formatDate(`${v}T12:00:00`, i18n.locale)
    return String(v)
  }
}

export function useYesNoChoice(field: CustomField, value: unknown, onValue: (v: FieldValue | null) => void) {
  const { t } = useLingui()
  if (field.type !== "checkbox") return { field, value, onValue }
  const yes = t`Yes`
  const no = t`No`
  return {
    field: { ...field, type: "select" as const, options: [yes, no] },
    value: isSet(value) ? (value === true ? yes : no) : null,
    onValue: (v: FieldValue | null) => onValue(v === null ? null : v === yes),
  }
}

export function byPosition(a: CustomField, b: CustomField) {
  return a.position - b.position || a.created_at.localeCompare(b.created_at)
}

export function useFieldTypeText() {
  const { t } = useLingui()
  return {
    text: t`Text`,
    number: t`Number`,
    date: t`Date`,
    select: t`Select`,
    checkbox: t`Checkbox`,
  } satisfies Record<CustomField["type"], string>
}
