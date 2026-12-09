import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Side } from "@/components/Side"
import type { Home } from "@/features/overview/data"
import { useSession } from "@/lib/session"
import { memberName, useMembers } from "@/lib/workspace"

const SHOWN = 8

export function Team({ home }: { home: Home }) {
  const { t, i18n } = useLingui()
  const me = useSession().membership.member_id
  const members = useMembers().data ?? []
  const load = new Map(home.team.members.map((m) => [m.member_id, m.open]))
  if (members.length < 2) return null
  const rows = members
    .map((m) => ({ member: m, open: load.get(m.id) ?? 0 }))
    .toSorted((a, b) => b.open - a.open || Number(b.member.online) - Number(a.member.online))
  const top = Math.max(1, ...rows.map((r) => r.open))
  const online = members.filter((m) => m.online && m.availability !== "away").length
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Side
      title={
        <span className="flex items-baseline justify-between">
          <Trans>Team</Trans>
          <span className="font-normal">
            <Trans>open conversations</Trans>
          </span>
        </span>
      }
    >
      <ul className="flex flex-col gap-1.5">
        {rows.slice(0, SHOWN).map(({ member, open }) => {
          const away = member.availability === "away"
          return (
            <li key={member.id} className="flex items-center gap-2.5">
              <PersonAvatar
                name={memberName(member)}
                size="sm"
                online={member.online && !away}
                src={member.avatar_url}
              />
              <span className="min-w-0 flex-1 truncate">
                {memberName(member)}
                <span className="text-muted-foreground">
                  {member.id === me
                    ? ` ${t`(you)`}`
                    : away
                      ? ` · ${t`Away`}`
                      : !member.online
                        ? ` · ${t`Offline`}`
                        : ""}
                </span>
              </span>
              <span aria-hidden className="h-1 w-12 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-muted-foreground/60"
                  style={{ width: `${(open / top) * 100}%` }}
                />
              </span>
              <span className="w-6 text-end font-medium tabular-nums">{number.format(open)}</span>
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        <Plural value={online} one="# person online." other="# people online." />{" "}
        {home.inbox.unassigned > 0 && (
          <Plural
            value={home.inbox.unassigned}
            one="# unassigned conversation is not counted."
            other="# unassigned conversations are not counted."
          />
        )}
      </p>
    </Side>
  )
}
