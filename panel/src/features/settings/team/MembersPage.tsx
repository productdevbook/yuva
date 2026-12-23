import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ListEmpty, ListFoot, ListFrame, ListSearch, ListTable, ListTools, type ListColumn } from "@/components/List"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Segments } from "@/components/SettingsBlocks"
import { Badge } from "@/components/ui/badge"
import { OpenCount } from "@/components/SettingRow"
import { useCounts } from "@/features/inbox/queries"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { InviteButton } from "@/features/settings/team/InvitesPage"
import { TeamTabs } from "@/features/settings/team/TeamTabs"
import { useMemberStatus } from "@/features/settings/team/useMemberStatus"
import type { Member, Role } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useMembers, useTeams } from "@/lib/workspace"

const order: Record<Role, number> = { owner: 0, admin: 1, agent: 2 }

function LastActive({ m }: { m: Member }) {
  const { i18n } = useLingui()
  if (m.online) return <Trans>Now</Trans>
  if (!m.last_active_at) return <span className="text-ink-quiet">—</span>
  return <>{formatRelative(m.last_active_at, i18n.locale)}</>
}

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
  const [query, setQuery] = useState("")
  const [role, setRole] = useState<Role | "all">("all")
  const name = membership.workspace.name
  const columns: ListColumn<Member>[] = [
    { key: "who", head: t`Member`, width: "minmax(0,2fr)", main: true, cell: (m) => <Who m={m} /> },
    {
      key: "role",
      head: t`Role`,
      width: "130px",
      end: true,
      cell: (m) => <Badge variant="secondary">{text.role[m.role]}</Badge>,
    },
    {
      key: "teams",
      head: t`Teams`,
      width: "160px",
      cell: (m) => {
        const names = teams.filter((x) => x.member_ids.includes(m.id)).map((x) => x.name)
        return (
          <span className="block truncate">
            {names.length ? names.join(", ") : <span className="text-ink-quiet">{t`No team`}</span>}
          </span>
        )
      },
    },
    {
      key: "open",
      head: t`Open conversations`,
      width: "160px",
      cell: (m) => {
        const n = load?.find((c) => c.id === m.id)?.count
        return n === undefined ? (
          <span className="text-ink-quiet">—</span>
        ) : (
          <span className="tabular-nums">
            <OpenCount n={n} />
          </span>
        )
      },
    },
    ...(canManage
      ? [
          {
            key: "active",
            head: t`Last active`,
            width: "160px",
            from: "lg" as const,
            cell: (m: Member) => <LastActive m={m} />,
          },
        ]
      : []),
  ]
  return (
    <SettingsPage
      part="members"
      title={t`Team`}
      wide
      intro={<Trans>The people who work in {name} and their teams.</Trans>}
      nav={<TeamTabs current="members" />}
      actions={canManage && <InviteButton />}
    >
      <Loaded query={members}>
        {(rows) => {
          const q = query.trim().toLocaleLowerCase()
          const shown = rows
            .filter((m) => role === "all" || m.role === role)
            .filter((m) => !q || `${m.name} ${m.email}`.toLocaleLowerCase().includes(q))
            .toSorted((a, b) => order[a.role] - order[b.role] || (a.name || a.email).localeCompare(b.name || b.email))
          return (
            <>
              <ListFrame>
                {rows.length > 5 && (
                  <ListTools>
                    <ListSearch label={t`Search by name or e-mail`} value={query} onChange={setQuery} />
                    <Segments<Role | "all">
                      label={t`Role`}
                      value={role}
                      onChange={setRole}
                      options={[
                        ["all", t`All`],
                        ["owner", text.role.owner],
                        ["admin", text.role.admin],
                        ["agent", text.role.agent],
                      ]}
                    />
                  </ListTools>
                )}
                <ListTable
                  label={t`Members`}
                  columns={columns}
                  rows={shown}
                  rowKey={(m) => m.id}
                  name={(m) => m.name || m.email}
                  to={(m) => `/team/${m.id}`}
                />
                {shown.length === 0 && <ListEmpty title={<Trans>No member matches.</Trans>} />}
                {shown.length > 0 && (
                  <ListFoot range={<Plural value={shown.length} one="# member" other="# members" />} />
                )}
              </ListFrame>
            </>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
