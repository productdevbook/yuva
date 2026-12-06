import { useLingui } from "@lingui/react/macro"

import { Field, FieldLabel } from "@/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export const COLORS = [
  "#71717a",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
]

export function ColorField({
  id,
  label,
  value,
  colors = COLORS,
  disabled,
  onChange,
}: {
  id: string
  label: React.ReactNode
  value: string
  colors?: string[]
  disabled?: boolean
  onChange: (color: string) => void
}) {
  const { t } = useLingui()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          value={[value]}
          disabled={disabled}
          aria-label={t`Color`}
          className="flex-wrap"
          onValueChange={([next]: string[]) => next && onChange(next)}
        >
          {colors.map((c) => (
            <ToggleGroupItem key={c} value={c} aria-label={c} size="sm">
              <span className="size-4 rounded-full" style={{ background: c }} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <input
          id={id}
          type="color"
          disabled={disabled}
          className="size-8 shrink-0 rounded-lg border"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </Field>
  )
}
