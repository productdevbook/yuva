import { useLingui } from "@lingui/react/macro"
import { UserPlusIcon } from "lucide-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { PopoverButton } from "@/components/PopoverButton"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { lazy } from "@/lib/lazy"
import { SHORTCUTS } from "@/lib/shortcuts"
import { memberName, useMemberMap } from "@/lib/workspace"

const AssignList = lazy(() =>
  import("@/features/conversation/header/AssignList").then((m) => ({ default: m.AssignList }))
)

export function AssignMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLingui()
  const { c } = useCurrent()
  const assignee = useMemberMap().get(c.assignee_id ?? "")
  return (
    <PopoverButton
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      className="w-72 gap-0 p-0"
      button={
        <Button
          variant="ghost"
          size="icon"
          className="max-sm:sr-only"
          aria-label={t`Assign`}
          title={`${t`Assign`} (${SHORTCUTS.hand.toUpperCase()})`}
        >
          {assignee ? <PersonAvatar name={memberName(assignee)} size="sm" /> : <UserPlusIcon />}
        </Button>
      }
    >
      <AssignList onClose={() => onOpenChange(false)} />
    </PopoverButton>
  )
}
