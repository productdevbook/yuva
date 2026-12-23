import { Trans, useLingui } from "@lingui/react/macro"

import { ListFrame, ListTable, type ListColumn } from "@/components/List"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Pill } from "@/components/Pill"
import { OpenCount } from "@/components/SettingRow"
import { useCounts } from "@/features/inbox/queries"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { InviteButton } from "@/features/settings/team/InvitesPage"
import { TeamTabs } from "@/features/settings/team/TeamTabs"
import { useMemberStatus } from "@/features/settings/team/useMemberStatus"
import type { Member, Role } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import { useMembers, useTeams } from "@/lib/workspace"

const order: Record<Role, number> = { owner: 0, admin: 1, agent: 2 }

function Who({ m }: { m: Member }) {
  const { t } = useLingui()
  const status = useMemberStatus()(m)
  const { membership } = useSession()
  const name = m.name || m.email
  return (
    <span className="flex min-w-0 items-center gap-3">
      <PersonAvatar name={name} src={m.avatar_url} online={m.online && m.availability === "auto"} size="sm" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium" dir="auto">
          {name}
          {m.id === membership.member_id && <span className="font-normal text-ink-quiet"> {t`(you)`}</span>}
        </span>
        <span className="truncate text-[13px] text-ink-quiet">
          <bdi>{m.email}</bdi>
        </span>
        <span className="sr-only">{status.text}</span>
      </span>
    </span>
  )
}

export function MembersPage() {
  const { t } = useLingui()
  const text = useEnumText()
  const { canManage, membership } = useSession()
  const members = useMembers()
  const teams = useTeams().data ?? []
  const load = useCounts(["conversation"], null).data?.assignees
  const name = membership.workspace.name
  const columns: ListColumn<Member>[] = [
    { key: "who", head: t`Member`, width: "minmax(0,2fr)", main: true, cell: (m) => <Who m={m} /> },
    {
      key: "role",
      head: t`Role`,
      width: "130px",
      end: true,
      cell: (m) => <Pill>{text.role[m.role]}</Pill>,
    },
    {
      key: "teams",
      head: t`Teams`,
      width: "160px",
      cell: (m) => {
        const names = teams.filter((x) => x.member_ids.includes(m.id)).map((x) => x.name)
        return (
          <span className="y-el block">
            {names.length ? names.join(", ") : <span className="y-q">{t`No team`}</span>}
          </span>
        )
      },
    },
    {
      key: "open",
      head: t`Open conversations`,
      width: "160px",
      phone: false,
      cell: (m) => {
        const n = load?.find((c) => c.id === m.id)?.count
        return n === undefined ? <span className="y-q">—</span> : <OpenCount n={n} />
      },
    },
  ]
  return (
    <SettingsPage
      part="members"
      page="Team"
      title={t`Team`}
      wide
      intro={<Trans>The people who work in {name} and their teams.</Trans>}
      nav={<TeamTabs current="members" />}
      actions={canManage && <InviteButton />}
    >
      <Loaded query={members}>
        {(rows) => (
          <ListFrame>
            <ListTable
              label={t`Members`}
              columns={columns}
              rows={rows.toSorted(
                (a, b) => order[a.role] - order[b.role] || (a.name || a.email).localeCompare(b.name || b.email)
              )}
              rowKey={(m) => m.id}
              name={(m) => m.name || m.email}
              to={(m) => `/team/${m.id}`}
            />
          </ListFrame>
        )}
      </Loaded>
    </SettingsPage>
  )
}
