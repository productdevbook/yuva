import { Trans } from "@lingui/react/macro"

import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useSnoozeTimes } from "@/features/conversation/snooze"
import type { Bulk } from "@/features/inbox/bulk/useBulk"
import { useSession } from "@/lib/session"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"
import { useLabels, useTeams } from "@/lib/workspace"

export function BulkItems({ bulk, spam, onIncident }: { bulk: Bulk; spam: boolean; onIncident: () => void }) {
  const { canManage } = useSession()
  const times = useSnoozeTimes()
  const labels = useLabels().data ?? []
  const teams = (useTeams().data ?? []).filter((x) => bulk.chosen.every((c) => x.inbox_ids.includes(c.inbox_id)))
  const trash = canManage && (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={bulk.trash}>
        <Trans>Move to the Trash</Trans>
        <DropdownMenuShortcut>{SHORTCUTS.trash}</DropdownMenuShortcut>
      </DropdownMenuItem>
    </>
  )
  if (spam)
    return (
      <>
        <DropdownMenuItem onClick={() => void bulk.done()}>
          <Trans>Done</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void bulk.block()}>
          <Trans>Block contact</Trans>
        </DropdownMenuItem>
        {trash}
      </>
    )
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Trans>Snooze</Trans>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-52">
          {times.map((o) => (
            <DropdownMenuItem key={o.label} onClick={() => void bulk.snooze(o.at, o.when)}>
              {o.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      {!bulk.allMine && (
        <DropdownMenuItem onClick={() => void bulk.assignToMe()}>
          <Trans>Assign to me</Trans>
          <DropdownMenuShortcut>{SHORTCUTS.hand}</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {bulk.canDistribute && (
        <DropdownMenuItem onClick={() => void bulk.distribute()}>
          <Trans>Spread among the online teammates</Trans>
        </DropdownMenuItem>
      )}
      {labels.length > 0 && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Trans>Label</Trans>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 w-52 overflow-y-auto">
            {labels.map((l) => (
              <DropdownMenuCheckboxItem
                key={l.id}
                checked={bulk.chosen.every((c) => c.labels.includes(l.id))}
                onCheckedChange={() => void bulk.label(l.id)}
              >
                <span className="truncate">{l.name}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      {teams.length > 0 && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Trans>Team</Trans>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 w-52 overflow-y-auto">
            {teams.map((x) => (
              <DropdownMenuItem key={x.id} onClick={() => bulk.team(x.id)}>
                <span className="truncate">{x.name}</span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem onClick={() => bulk.team(null)}>
              <Trans>Remove the team</Trans>
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={bulk.read}>
        {bulk.anyUnread ? <Trans>Mark as read</Trans> : <Trans>Mark as unread</Trans>}
        <DropdownMenuShortcut>{SHORTCUTS.unread}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={bulk.star}>
        {bulk.allStarred ? <Trans>Remove the star</Trans> : <Trans>Star</Trans>}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onIncident}>
        <Trans>Link to an incident</Trans>
        <DropdownMenuShortcut>{keyLabel(SHORTCUTS.linkSelected).join("")}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void bulk.spam(true)}>
        <Trans>Mark as spam</Trans>
        <DropdownMenuShortcut>{SHORTCUTS.spam}</DropdownMenuShortcut>
      </DropdownMenuItem>
      {trash}
    </>
  )
}
