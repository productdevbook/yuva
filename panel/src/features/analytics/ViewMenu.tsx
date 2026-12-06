import { useLingui } from "@lingui/react/macro"
import { ListFilterIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup } from "@/components/ui/dropdown-menu"
import { useCompareMenu } from "@/features/analytics/PeriodPicker"
import { useSegmentMenu } from "@/features/analytics/Segments"
import { useView } from "@/features/analytics/state"

export function ViewMenu({
  propertyId,
  compare,
  segments,
}: {
  propertyId: string
  compare: boolean
  segments: boolean
}) {
  const { t } = useLingui()
  const { view } = useView()
  const comparison = useCompareMenu()
  const segment = useSegmentMenu(propertyId)
  const count = (segments ? view.filters.length : 0) + (compare && comparison.active ? 1 : 0)
  if (!compare && !(segments && segment.menu)) return null
  return (
    <>
      <MenuButton
        align="end"
        className="w-56"
        button={
          <Button variant="outline">
            <ListFilterIcon data-icon="inline-start" />
            {t`Filter`}
            {count > 0 && <span className="text-muted-foreground tabular-nums">{count}</span>}
          </Button>
        }
      >
        <DropdownMenuGroup>
          {compare && comparison.menu}
          {segments && segment.menu}
        </DropdownMenuGroup>
      </MenuButton>
      {comparison.dialog}
      {segment.dialogs}
    </>
  )
}
