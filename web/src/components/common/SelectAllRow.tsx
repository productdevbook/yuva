import { useLingui } from "@lingui/react/macro"

import { Checkbox } from "@/components/ui/checkbox"
import type { Selection } from "@/hooks/use-selection"

export function SelectAllRow({
  selection,
  total,
  label,
  children,
  testId = "select-all",
}: {
  selection: Selection
  total: number
  label?: string
  children?: React.ReactNode
  testId?: string
}) {
  const { t } = useLingui()
  if (total === 0) return null
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-hairline ps-1.5 pe-4 text-caption text-faint">
      <span className="flex size-6 items-center justify-center">
        <Checkbox
          tone="ink"
          checked={selection.all}
          indeterminate={selection.count > 0 && !selection.all}
          onCheckedChange={() => selection.toggleAll()}
          aria-label={label ?? t`Select all`}
          title={t`Select all · X selects one by one`}
          data-testid={testId}
        />
      </span>
      <span className="grow truncate">{children ?? t`Select all`}</span>
    </div>
  )
}
