import { Trans, useLingui } from "@lingui/react/macro"
import { UserIcon } from "lucide-react"

import { PopoverButton } from "@/components/PopoverButton"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { memberName, useMemberMap, useTeams } from "@/lib/workspace"

const AssignList = lazy(() =>
  import("@/features/conversation/header/AssignList").then((m) => ({ default: m.AssignList }))
)

export function AssignMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLingui()
  const { c } = useCurrent()
  const me = useSession().membership.member_id
  const assignee = useMemberMap().get(c.assignee_id ?? "")
  const team = useTeams().data?.find((x) => x.id === c.team_id)?.name
  const who = assignee ? (assignee.id === me ? t`You` : memberName(assignee)) : team
  return (
    <PopoverButton
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      className="w-72 gap-0 p-0"
      button={
        <Button
          variant="outline"
          size="sm"
          className="max-w-48 max-sm:size-11 max-sm:px-0"
          title={`${t`Assign`} (${SHORTCUTS.hand.toUpperCase()})`}
        >
          <UserIcon data-icon="inline-start" />
          <span className="truncate max-sm:sr-only">{who ?? <Trans>Unassigned</Trans>}</span>
        </Button>
      }
    >
      <AssignList onClose={() => onOpenChange(false)} />
    </PopoverButton>
  )
}
