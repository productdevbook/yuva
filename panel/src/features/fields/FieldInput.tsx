import { Suspense } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { isSet, type FieldValue } from "@/features/fields/value"
import { useResetState } from "@/hooks/use-reset-state"
import type { CustomField } from "@/lib/api"
import { lazy } from "@/lib/lazy"

const FieldSelect = lazy(() => import("@/features/fields/FieldSelect").then((m) => ({ default: m.FieldSelect })))

function show(v: unknown) {
  return isSet(v) && typeof v !== "boolean" ? String(v) : ""
}

export function FieldInput({
  field,
  value,
  onValue,
  immediate,
  id,
  invalid,
}: {
  field: CustomField
  value: unknown
  onValue: (v: FieldValue | null) => void
  immediate?: boolean
  id: string
  invalid?: boolean
}) {
  const [draft, setDraft] = useResetState(show(value), value)
  const common = { id, "aria-invalid": invalid || undefined }

  if (field.type === "checkbox")
    return <Checkbox {...common} checked={value === true} onCheckedChange={(on) => onValue(on === true)} />
  if (field.type === "select")
    return (
      <Suspense fallback={<Skeleton className="h-8 w-full" />}>
        <FieldSelect {...common} options={field.options} value={value} onValue={onValue} />
      </Suspense>
    )
  const parse = (raw: string): FieldValue | null => {
    const s = raw.trim()
    if (s === "") return null
    if (field.type !== "number") return s
    const n = Number(s)
    return Number.isFinite(n) ? n : null
  }
  const send = (raw: string) => {
    const next = parse(raw)
    if (next !== (isSet(value) ? value : null)) onValue(next)
  }
  const atOnce = immediate || field.type === "date"
  return (
    <Input
      {...common}
      type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      step={field.type === "number" ? "any" : undefined}
      maxLength={field.type === "text" ? 1000 : undefined}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value)
        if (atOnce) send(e.target.value)
      }}
      onBlur={() => !atOnce && send(draft)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || immediate) return
        e.preventDefault()
        send(draft)
      }}
    />
  )
}
