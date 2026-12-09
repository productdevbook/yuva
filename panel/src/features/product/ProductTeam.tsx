import { Trans, useLingui } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Side } from "@/components/Side"
import type { Home } from "@/features/overview/data"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

function Load({ name, open, most, empty }: { name: string; open: number; most: number; empty?: boolean }) {
  return (
    <li className="flex items-center gap-2">
      {empty ? (
        <span aria-hidden className="size-6 shrink-0 rounded-full border border-dashed" />
      ) : (
        <PersonAvatar name={name} size="sm" />
      )}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span aria-hidden className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
        <span
          className={cn("block h-full rounded-full", empty ? "bg-destructive" : "bg-foreground/60")}
          style={{ width: `${Math.max(8, (open / most) * 100)}%` }}
        />
      </span>
      <span className="w-6 shrink-0 text-end tabular-nums">{open}</span>
    </li>
  )
}

export function ProductTeam({ home }: { home: Home }) {
  const { t } = useLingui()
  const members = useMemberMap()
  const loads = home.team.members.filter((m) => m.open > 0).toSorted((a, b) => b.open - a.open)
  const unassigned = home.inbox.unassigned
  if (loads.length === 0 && unassigned === 0) return null
  const most = Math.max(unassigned, ...loads.map((m) => m.open))
  return (
    <Side
      title={
        <>
          <Trans>Team</Trans>
          <span className="ms-2 rounded-full bg-foreground/5 px-1.5 tabular-nums">{loads.length}</span>
        </>
      }
    >
      <p className="text-muted-foreground">
        <Trans>Who has how many open conversations</Trans>
      </p>
      <ul className="flex flex-col gap-2">
        {loads.map((m) => {
          const member = members.get(m.member_id)
          return (
            <Load key={m.member_id} name={member ? memberName(member) : t`Former member`} open={m.open} most={most} />
          )
        })}
        {unassigned > 0 && <Load empty name={t`Unassigned`} open={unassigned} most={most} />}
      </ul>
    </Side>
  )
}
