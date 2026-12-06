import { useLingui } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"
import { lazy } from "react"

import { MenuButton } from "@/components/common/MenuButton"

const load = () => import("@/features/conversation/header/SnoozeItems")
const SnoozeItems = lazy(load)

export function SnoozeMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLingui()
  return (
    <MenuButton
      open={open}
      onOpenChange={onOpenChange}
      load={load}
      menu={<SnoozeItems />}
      variant="plain"
      size="icon-bar-tall"
      aria-label={t`Snooze (S)`}
      title={t`Snooze (S)`}
      data-testid="snooze-menu"
    >
      <ClockIcon />
    </MenuButton>
  )
}
