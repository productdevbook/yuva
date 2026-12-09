import { Plural, Trans } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useSnoozeTimes } from "@/features/conversation/snooze"
import type { Bulk } from "@/features/inbox/bulk/useBulk"
import { ProductMark } from "@/components/ProductMark"
import { useSession } from "@/lib/session"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"
import { memberName, useLabels, useTeams } from "@/lib/workspace"

function Trash({ bulk }: { bulk: Bulk }) {
  const { canManage } = useSession()
  if (!canManage) return null
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={bulk.trash}>
        <Trans>Move to the Trash</Trans>
        <DropdownMenuShortcut>{SHORTCUTS.trash}</DropdownMenuShortcut>
      </DropdownMenuItem>
    </>
  )
}

export function SpamItems({ bulk }: { bulk: Bulk }) {
  return (
    <>
      <DropdownMenuItem onClick={() => void bulk.done()}>
        <Trans>Done</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void bulk.block()}>
        <Trans>Block contact</Trans>
      </DropdownMenuItem>
      <Trash bulk={bulk} />
    </>
  )
}

export function AssignItems({ bulk }: { bulk: Bulk }) {
  const me = useSession().membership.member_id
  const load = new Map(bulk.load.map((a) => [a.id, a.count]))
  const people = bulk.assignable.filter((m) => m.id !== me)
  return (
    <>
      {!bulk.allMine && (
        <DropdownMenuItem onClick={() => void bulk.assignToMe()}>
          <Trans>Assign to me</Trans>
          <DropdownMenuShortcut>{SHORTCUTS.hand}</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {bulk.canDistribute && (
        <DropdownMenuItem onClick={() => void bulk.distribute()}>
          <Trans>Spread among the online teammates</Trans>
          <DropdownMenuShortcut>
            <Plural value={bulk.online} one="# person" other="# people" />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {people.length > 0 && (
        <DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>
            <Trans>Teammates · open conversations</Trans>
          </DropdownMenuLabel>
          {people.map((m) => (
            <DropdownMenuItem key={m.id} onClick={() => void bulk.assign(m.id)}>
              <PersonAvatar name={memberName(m)} online={m.online && m.availability !== "away"} size="sm" />
              <span className="min-w-0 flex-1 truncate">{memberName(m)}</span>
              <DropdownMenuShortcut className="tabular-nums">{load.get(m.id) ?? 0}</DropdownMenuShortcut>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      )}
      {!bulk.allUnassigned && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void bulk.assign(null)}>
            <Trans>Unassign</Trans>
          </DropdownMenuItem>
        </>
      )}
    </>
  )
}

export function LabelItems({ bulk }: { bulk: Bulk }) {
  const labels = useLabels().data ?? []
  if (labels.length === 0)
    return (
      <DropdownMenuItem disabled>
        <Trans>No labels yet</Trans>
      </DropdownMenuItem>
    )
  return labels.map((l) => (
    <DropdownMenuCheckboxItem
      key={l.id}
      checked={bulk.chosen.every((c) => c.labels.includes(l.id))}
      onCheckedChange={() => void bulk.label(l.id)}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />
      <span className="truncate">{l.name}</span>
    </DropdownMenuCheckboxItem>
  ))
}

export function StatusItems({ bulk }: { bulk: Bulk }) {
  return (
    <>
      <DropdownMenuItem onClick={() => void bulk.status("open")}>
        <Trans>Open</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void bulk.status("pending")}>
        <Trans>Waiting for the customer</Trans>
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void bulk.done()}>
        <Trans>Done</Trans>
        <DropdownMenuShortcut>{SHORTCUTS.close}</DropdownMenuShortcut>
      </DropdownMenuItem>
    </>
  )
}

export function SnoozeItems({ bulk }: { bulk: Bulk }) {
  const times = useSnoozeTimes()
  return times.map((o) => (
    <DropdownMenuItem key={o.label} onClick={() => void bulk.snooze(o.at, o.when)}>
      {o.label}
      {o.detail && <DropdownMenuShortcut>{o.detail}</DropdownMenuShortcut>}
    </DropdownMenuItem>
  ))
}

export function MoveItems({ bulk }: { bulk: Bulk }) {
  const here = new Set(bulk.chosen.map((c) => c.inbox_id))
  return bulk.inboxes.map((i) => (
    <DropdownMenuItem key={i.id} disabled={here.size === 1 && here.has(i.id)} onClick={() => void bulk.move(i.id)}>
      <ProductMark inbox={i} size="xs" />
      <span className="truncate">{i.name}</span>
    </DropdownMenuItem>
  ))
}

export function MoreItems({ bulk, onIncident }: { bulk: Bulk; onIncident: () => void }) {
  const teams = (useTeams().data ?? []).filter((x) => bulk.chosen.every((c) => x.inbox_ids.includes(c.inbox_id)))
  return (
    <>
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
      <Trash bulk={bulk} />
    </>
  )
}
