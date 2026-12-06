import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { lazy } from "react"

import { firstName } from "@/features/conversation/actions"
import { useCurrent } from "@/features/conversation/current"
import { PopupButton } from "@/components/common/PopupButton"
import { memberName, useMemberMap } from "@/lib/workspace"

const AssignList = lazy(() => import("@/features/conversation/header/AssignList"))

export function AssignMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLingui()
  const { c } = useCurrent()
  const assignee = useMemberMap().get(c.assignee_id ?? "")
  return (
    <PopupButton
      open={open}
      onOpenChange={onOpenChange}
      popup={<AssignList onClose={() => onOpenChange(false)} />}
      popupClassName="p-1.5"
      variant="plain"
      size="bar-tall"
      className="max-w-48"
      title={t`Assign (A)`}
      data-testid="hand-menu"
    >
      <span className="min-w-0 truncate" data-testid={assignee ? "header-assignee" : undefined}>
        {assignee ? firstName(memberName(assignee)) : <Trans>Unassigned</Trans>}
      </span>
      <ChevronDownIcon />
    </PopupButton>
  )
}
