import { useLingui } from "@lingui/react/macro"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { LABELS, useLabelText } from "@/features/changelog/text"
import type { ChangelogLabel } from "@/lib/api"

export function LabelPicker({
  value,
  disabled,
  onChange,
}: {
  value: ChangelogLabel[]
  disabled?: boolean
  onChange: (value: ChangelogLabel[]) => void
}) {
  const { t } = useLingui()
  const text = useLabelText()
  return (
    <ToggleGroup
      multiple
      variant="outline"
      spacing={0}
      aria-label={t`Labels`}
      disabled={disabled}
      value={value}
      onValueChange={(next: string[]) => next.length > 0 && onChange(LABELS.filter((l) => next.includes(l)))}
    >
      {LABELS.map((l) => (
        <ToggleGroupItem key={l} value={l}>
          {text[l]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
