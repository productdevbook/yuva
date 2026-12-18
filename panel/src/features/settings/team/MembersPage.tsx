import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { SearchField } from "@/components/SearchField"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/SettingsCard"
import { Lead, Segments } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useInvites } from "@/features/settings/team/queries"
import { useMemberStatus } from "@/features/settings/team/useMemberStatus"
import { useNow } from "@/hooks/use-now"
import type { Member, Role } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { useSession } from "@/lib/session"
import { useMembers, useTeams } from "@/lib/workspace"
import { ChevronRightIcon } from "lucide-react"

const order: Record<Role, number> = { owner: 0, admin: 1, agent: 2 }

function Summary({ total }: { total: number }) {
  const { membership, canManage } = useSession()
  const invites = useInvites().data ?? []
  const now = useNow(60_000)
  const expired = invites.filter((i) => new Date(i.expires_at).getTime() < now).length
  const waiting = invites.length - expired
  const name = membership.workspace.name
  return (
    <Lead>
      <Trans>
        {name} has <Plural value={total} one="# member" other="# members" />
      </Trans>
      {canManage && waiting > 0 && (
        <>
          {"; "}
          <Link to="/team/invites" className="font-medium text-primary">
            <Plural value={waiting} one="# invite is waiting" other="# invites are waiting" />
          </Link>
        </>
      )}
      {canManage && expired > 0 && (
        <>
          {"; "}
          <Link to="/team/invites" className="font-medium text-primary">
            <Plural value={expired} one="# invite expired" other="# invites expired" />
          </Link>
        </>
      )}
      .
    </Lead>
  )
}

const COLS = "sm:grid-cols-[2rem_minmax(0,1.6fr)_6.5rem_minmax(0,1fr)_1rem]"
const COLS_ACTIVE = "sm:grid-cols-[2rem_minmax(0,1.6fr)_6.5rem_minmax(0,1fr)_7.5rem_1rem]"

function LastActive({ m }: { m: Member }) {
  const { i18n } = useLingui()
  if (m.online) return <Trans>Now</Trans>
  if (!m.last_active_at) return <span className="text-muted-foreground">—</span>
  return <>{formatRelative(m.last_active_at, i18n.locale)}</>
}

function Row({ m, teams, active }: { m: Member; teams: string[]; active: boolean }) {
  const { t } = useLingui()
  const text = useEnumText()
  const status = useMemberStatus()(m)
  const { membership } = useSession()
  const name = m.name || m.email
  return (
    <Link
      to={`/team/${m.id}`}
      role="listitem"
      className={cn(
        "grid min-h-14 grid-cols-[2rem_minmax(0,1fr)_1rem] items-center gap-x-3 border-t px-4 py-2 outline-none first:border-t-0 [&:nth-child(2)]:border-t-0 hover:bg-muted/60 focus-visible:bg-muted sm:px-[18px]",
        active ? COLS_ACTIVE : COLS
      )}
    >
      <PersonAvatar name={name} online={m.online && m.availability === "auto"} size="sm" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm" dir="auto">
          {name}
          {m.id === membership.member_id && <span className="text-muted-foreground"> {t`(you)`}</span>}
        </span>
        <span className="truncate text-[13px] text-muted-foreground">
          <bdi>{m.email}</bdi>
          <span className="sm:hidden">
            {" · "}
            {text.role[m.role]}
          </span>
        </span>
        <span className="sr-only">{status.text}</span>
      </span>
      <span className="text-[13px] font-medium max-sm:hidden">{text.role[m.role]}</span>
      <span className="truncate text-[13px] max-sm:hidden">
        {teams.length ? teams.join(", ") : <span className="text-muted-foreground">{t`No team`}</span>}
      </span>
      {active && (
        <span className="truncate text-[13px] max-sm:hidden">
          <LastActive m={m} />
        </span>
      )}
      <ChevronRightIcon className="size-4 text-muted-foreground rtl:rotate-180" />
    </Link>
  )
}

export function MembersPage() {
  const { t } = useLingui()
  const text = useEnumText()
  const { canManage } = useSession()
  const members = useMembers()
  const teams = useTeams().data ?? []
  const [query, setQuery] = useState("")
  const [role, setRole] = useState<Role | "all">("all")
  const total = members.data?.length ?? 0
  return (
    <SettingsPage
      part="members"
      intro={
        <Trans>Everyone in the workspace; their role sets what they manage, their teams which inboxes they see.</Trans>
      }
      meta={total > 0 && <Badge variant="outline">{total}</Badge>}
      actions={
        canManage && (
          <LinkButton to="/team/invites" variant="default">
            <Trans>Invite</Trans>
          </LinkButton>
        )
      }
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
              <Summary total={rows.length} />
              <Card
                rows={
                  <div role="list" aria-label={t`Members`} className="border-t">
                    <div
                      className={cn(
                        "grid gap-x-3 border-b bg-band px-[18px] py-1.5 text-xs font-medium text-muted-foreground max-sm:hidden",
                        canManage ? COLS_ACTIVE : COLS
                      )}
                    >
                      <span />
                      <span>{t`Member`}</span>
                      <span>{t`Role`}</span>
                      <span>{t`Teams`}</span>
                      {canManage && <span>{t`Last active`}</span>}
                      <span />
                    </div>
                    {shown.map((m) => (
                      <Row
                        key={m.id}
                        m={m}
                        active={canManage}
                        teams={teams.filter((x) => x.member_ids.includes(m.id)).map((x) => x.name)}
                      />
                    ))}
                    {shown.length === 0 && (
                      <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                        <Trans>No member matches.</Trans>
                      </p>
                    )}
                  </div>
                }
                foot={
                  <p>
                    <Trans>A member’s page shows their role, teams and sender addresses.</Trans>
                  </p>
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SearchField label={t`Search by name or e-mail`} value={query} onChange={setQuery} />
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
                </div>
              </Card>
            </>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
