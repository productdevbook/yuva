import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Box } from "@/components/Box"
import { PersonAvatar } from "@/components/PersonAvatar"
import type { Home } from "@/features/overview/data"
import { useTodayReport } from "@/features/overview/Today"
import { useSession } from "@/lib/session"
import { memberName, useMembers } from "@/lib/workspace"

const SHOWN = 8

function Load({ open, replies }: { open: string; replies?: string }) {
  return replies === undefined ? (
    <Trans>{open} open</Trans>
  ) : (
    <Trans>
      {open} open · {replies} replies today
    </Trans>
  )
}

export function Team({ home }: { home: Home }) {
  const { t, i18n } = useLingui()
  const me = useSession().membership.member_id
  const members = useMembers().data ?? []
  const today = useTodayReport()
  const load = new Map(home.team.members.map((m) => [m.member_id, m.open]))
  if (members.length < 2) return null
  const replied = (id: string) =>
    today.data
      ? (today.data.groups?.find((g) => g.key === id)?.series.find((p) => p.start.slice(0, 10) === today.day)?.values
          .replies ?? 0)
      : undefined
  const rows = members
    .map((m) => ({ member: m, open: load.get(m.id) ?? 0 }))
    .toSorted((a, b) => Number(b.member.online) - Number(a.member.online) || b.open - a.open)
  const online = members.filter((m) => m.online && m.availability !== "away").length
  const unassigned = home.inbox.unassigned
  return (
    <Box
      label={t`Team`}
      title={<Trans>Team</Trans>}
      note={<Plural value={online} one="# person online" other="# people online" />}
      foot={
        unassigned > 0 && (
          <>
            <Plural
              value={unassigned}
              one="# conversation is not assigned to anyone"
              other="# conversations are not assigned to anyone"
            />
            <Link to="/inbox?assignee=unassigned" className="ms-auto font-medium text-link hover:underline">
              <Trans>Assign</Trans>
            </Link>
          </>
        )
      }
    >
      {rows.slice(0, SHOWN).map(({ member, open }) => {
        const away = member.availability === "away"
        const n = replied(member.id)
        return (
          <Link
            key={member.id}
            to={`/team/${member.id}`}
            className="flex min-h-[52px] items-center gap-3 border-t px-4 py-2 outline-none first:border-t-0 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <PersonAvatar name={memberName(member)} online={member.online && !away} src={member.avatar_url} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">
                {memberName(member)}
                {member.id === me ? ` ${t`(you)`}` : away ? ` · ${t`Away`}` : ""}
              </span>
              <span className="text-[13px] text-ink-quiet tabular-nums">
                <Load open={i18n.number(open)} replies={n === undefined ? undefined : i18n.number(n)} />
              </span>
            </span>
          </Link>
        )
      })}
    </Box>
  )
}
