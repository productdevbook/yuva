import { Input } from "@/components/ui/input"
import { MAX_DAYS } from "@/features/broadcasts/audience"

export function DayInput({
  kind,
  value,
  label,
  disabled,
  onChange,
}: {
  kind: "date" | "days"
  value: string
  label: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <Input
      {...(kind === "date" ? { type: "date" } : { type: "number", min: 1, max: MAX_DAYS, step: 1 })}
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
