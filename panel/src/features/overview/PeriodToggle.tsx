import { useLingui } from "@lingui/react/macro"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Period } from "@/features/overview/queries"

export function PeriodToggle({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const { t } = useLingui()
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      aria-label={t`Period`}
      value={[String(value)]}
      onValueChange={([next]: string[]) => next && onChange(Number(next) as Period)}
    >
      <ToggleGroupItem value="7">{t`7 days`}</ToggleGroupItem>
      <ToggleGroupItem value="14">{t`14 days`}</ToggleGroupItem>
      <ToggleGroupItem value="30">{t`30 days`}</ToggleGroupItem>
    </ToggleGroup>
  )
}
