import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { useState } from "react"
import { Link, useRoute } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { FactsPane } from "@/components/Page"
import { PersonAvatar } from "@/components/PersonAvatar"
import { ChangeButton, SettingCard, SettingRow, OpenCount } from "@/components/SettingRow"
import { CheckList, RadioList } from "@/components/SettingsBlocks"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useConversations, useCounts } from "@/features/inbox/queries"
import { LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { MemberAddresses } from "@/features/settings/team/MemberAddresses"
import { RemoveMember } from "@/features/settings/team/RemoveMember"
import { useMemberStatus, useRoleHint } from "@/features/settings/team/useMemberStatus"
import { api, unwrap, type Member, type Role } from "@/lib/api"
import { ROLES, useEnumText } from "@/lib/enums"
import { formatDate, formatDuration, formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useInboxes, useMembers, useTeams } from "@/lib/workspace"
import { addDays, browserZone, localParts } from "@/lib/zones"

function useUpdateMember(m: Member) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { role?: Role; title?: string }) =>
      unwrap(api.PATCH("/v1/members/{memberId}", { params: { path: { memberId: m.id } }, body })),
    keys.members(ws)
  )
}

function TitleDialog({ m, onClose }: { m: Member; onClose: () => void }) {
  const { t } = useLingui()
  const save = useUpdateMember(m)
  const [title, setTitle] = useState(m.title)
  return (
    <LinkForm
      title={t`Job title`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready
      error={save.error}
      onSubmit={() =>
        title.trim() === m.title ? onClose() : save.mutate({ title: title.trim() }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <TextField
        id="member-title"
        label={<Trans>Job title</Trans>}
        hint={<Trans>Shown next to the name in signatures. Up to 100 characters; leave it empty for none.</Trans>}
        autoFocus
        maxLength={100}
        value={title}
        onChange={setTitle}
      />
    </LinkForm>
  )
}

function RoleDialog({ m, onClose }: { m: Member; onClose: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { isOwner } = useSession()
  const save = useUpdateMember(m)
  const [role, setRole] = useState(m.role)
  const name = m.name || m.email
  return (
    <LinkForm
      title={<Trans>Role for {name}</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready
      error={save.error}
      onSubmit={() => (role === m.role ? onClose() : save.mutate({ role }, { onSuccess: onClose }))}
      onClose={onClose}
    >
      <RadioList<Role>
        id="member-role"
        label={t`Role`}
        value={role}
        onChange={setRole}
        options={ROLES.toReversed().map((r) => ({
          value: r,
          title: text.role[r],
          hint: r === "owner" && !isOwner ? t`Only an owner can make someone an owner.` : hint[r],
          disabled: r === "owner" && !isOwner,
        }))}
      />
    </LinkForm>
  )
}

function TeamsDialog({ m, onClose }: { m: Member; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const teams = useTeams().data ?? []
  const inboxes = useInboxes().data ?? []
  const mine = teams.filter((x) => x.member_ids.includes(m.id)).map((x) => x.id)
  const [picked, setPicked] = useState(mine)
  const save = useChange(async () => {
    for (const teamId of picked.filter((id) => !mine.includes(id)))
      await unwrap(api.PUT("/v1/teams/{teamId}/members/{memberId}", { params: { path: { teamId, memberId: m.id } } }))
    for (const teamId of mine.filter((id) => !picked.includes(id)))
      await unwrap(
        api.DELETE("/v1/teams/{teamId}/members/{memberId}", { params: { path: { teamId, memberId: m.id } } })
      )
  }, keys.teams(ws))
  const same = picked.length === mine.length && picked.every((id) => mine.includes(id))
  return (
    <LinkForm
      title={t`Teams`}
      description={<Trans>A member sees the inboxes of their teams.</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready
      error={save.error}
      onSubmit={() => (same ? onClose() : save.mutate(undefined, { onSuccess: onClose }))}
      onClose={onClose}
    >
      <CheckList
        id="member-teams"
        label={t`Teams`}
        value={picked}
        onChange={setPicked}
        options={teams.map((x) => ({
          value: x.id,
          title: x.name,
          hint: inboxes
            .filter((i) => x.inbox_ids.includes(i.id))
            .map((i) => i.name)
            .join(", "),
        }))}
      />
    </LinkForm>
  )
}

function useWeek(memberId: string) {
  const { workspaceId: ws } = useSession()
  const [query] = useState(() => {
    const timezone = browserZone()
    const to = localParts(timezone, new Date()).date
    return {
      timezone,
      to,
      from: addDays(to, -6),
      member_id: memberId,
      metrics: ["replies" as const, "closed" as const, "first_reply" as const, "ratings" as const],
    }
  })
  return useQuery({
    queryKey: [...keys.stats(ws), "report", "member-week", query],
    queryFn: () => unwrap(api.GET("/v1/reports", { params: { query } })),
    staleTime: 300_000,
    retry: false,
  })
}

function Figures({ m }: { m: Member }) {
  const { i18n } = useLingui()
  const week = useWeek(m.id)
  if (week.error) return null
  const v = week.data?.totals
  const num = new Intl.NumberFormat(i18n.locale)
  const rated = v?.ratings ? v.ratings.good + v.ratings.bad : 0
  const figures: [React.ReactNode, React.ReactNode][] = [
    [<Trans key="r">Replies, 7 days</Trans>, v?.replies === undefined ? "–" : num.format(v.replies)],
    [<Trans key="c">Finished</Trans>, v?.closed === undefined ? "–" : num.format(v.closed)],
    [
      <Trans key="f">First reply, median</Trans>,
      v?.first_reply_median_seconds === undefined ? "–" : formatDuration(v.first_reply_median_seconds, i18n.locale),
    ],
    [
      <Trans key="s">Satisfied</Trans>,
      !v?.ratings || rated === 0
        ? "–"
        : new Intl.NumberFormat(i18n.locale, { style: "percent" }).format(v.ratings.good / rated),
    ],
  ]
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-4 max-sm:grid-cols-2 [&>*]:border-line max-sm:[&>*:nth-child(n+3)]:border-t sm:[&>*+*]:border-s max-sm:[&>*:nth-child(even)]:border-s">
        {figures.map(([label, value], i) => (
          <div key={i} className="flex flex-col p-4">
            <span className="text-[13px] text-ink-quiet">{label}</span>
            <span className="text-2xl leading-8 font-semibold tabular-nums" aria-busy={!v}>
              {value}
            </span>
          </div>
        ))}
      </div>
      <div className="flex min-h-11 items-center border-t px-4">
        <Link to={`/reports?member=${m.id}`} className="text-[13px] font-medium text-link hover:underline">
          <Trans>Compare in the support report</Trans>
        </Link>
      </div>
    </section>
  )
}

type Editing = "title" | "role" | "teams" | "remove" | null

function AssignedConversations({ m, open }: { m: Member; open?: number }) {
  const { t } = useLingui()
  const text = useEnumText()
  const products = useProducts()
  const list = useConversations({ assignee: m.id, status: ["open", "pending", "snoozed"] })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <SettingCard
      title={<Trans>Assigned conversations</Trans>}
      count={open !== undefined && <OpenCount n={open} />}
      action={
        <LinkButton to={`/inbox?assignee=${m.id}`} variant="ghost" size="sm">
          <Trans>Open in the inbox</Trans>
        </LinkButton>
      }
    >
      {items.slice(0, 10).map((c) => (
        <Link
          key={c.id}
          to={`/inbox/${c.id}`}
          className="flex min-h-[52px] items-center gap-3 px-4 py-2 outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
        >
          <ProductMark inbox={productOf(products, c.inbox_id)?.inbox} size="xs" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium" dir="auto">
              {c.contact.name || c.contact.email || t`Unknown sender`}
            </span>
            <span className="truncate text-[13px] leading-[18px] text-ink-quiet" dir="auto">
              {c.subject || t`No subject`}
            </span>
          </span>
          <Pill tone={c.status === "open" ? "info" : "neutral"}>{text.statusOf(c.status, c.kind)}</Pill>
        </Link>
      ))}
    </SettingCard>
  )
}

function MemberDetail({ m, editing, setEditing }: { m: Member; editing: Editing; setEditing: (e: Editing) => void }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { canManage, membership } = useSession()
  const teams = useTeams().data ?? []
  const open = useCounts(["conversation"], null).data?.assignees.find((c) => c.id === m.id)?.count
  const name = m.name || m.email
  const first = name.split(" ")[0]
  const you = membership.member_id === m.id
  const removable = canManage && !you && m.role !== "owner"
  const mine = teams.filter((x) => x.member_ids.includes(m.id))
  const close = () => setEditing(null)
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_316px] max-xl:lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Figures m={m} />
        <AssignedConversations m={m} open={open} />
        {canManage && (
          <SettingCard label={t`Member`}>
            <SettingRow
              name={<Trans>Job title</Trans>}
              value={m.title ? <bdi>{m.title}</bdi> : <span className="text-ink-quiet">{t`Not set`}</span>}
              hint={<Trans>Shown next to {first}’s name in signatures.</Trans>}
              action={
                <ChangeButton onClick={() => setEditing("title")}>
                  <Trans>Change</Trans>
                </ChangeButton>
              }
            />
            {teams.length > 0 && (
              <SettingRow
                name={<Trans>Teams</Trans>}
                value={
                  mine.length ? (
                    mine.map((x) => x.name).join(", ")
                  ) : (
                    <span className="text-ink-quiet">{t`No team`}</span>
                  )
                }
                hint={<Trans>{first} sees the inboxes of these teams.</Trans>}
                action={
                  <ChangeButton onClick={() => setEditing("teams")}>
                    <Trans>Change</Trans>
                  </ChangeButton>
                }
              />
            )}
          </SettingCard>
        )}
        {canManage && <MemberAddresses member={m} />}
      </div>
      <FactsPane className="max-lg:order-first">
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">
            <Trans>Membership</Trans>
          </h2>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 [&_dd]:text-end [&_dt]:text-ink-quiet">
            <dt>{t`Role`}</dt>
            <dd>{text.role[m.role]}</dd>
            {m.title && (
              <>
                <dt>{t`Job title`}</dt>
                <dd className="break-words">
                  <bdi>{m.title}</bdi>
                </dd>
              </>
            )}
            <dt>{t`Teams`}</dt>
            <dd className="break-words">{mine.length ? mine.map((x) => x.name).join(", ") : t`No team`}</dd>
            <dt>{t`Joined`}</dt>
            <dd>{formatDate(m.created_at, i18n.locale)}</dd>
          </dl>
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="font-semibold">
            <Trans>What can the role do?</Trans>
          </h2>
          <p className="text-[13px]">
            {hint[m.role]}{" "}
            <Link to="/settings/roles" className="font-medium text-link hover:underline">
              <Trans>All roles</Trans>
            </Link>
          </p>
        </div>
        {canManage && (
          <div className="flex flex-col items-start gap-2">
            <h2 className="font-semibold">
              <Trans>Danger zone</Trans>
            </h2>
            <p className="text-[13px] text-ink-quiet">
              {you ? (
                <Trans>You cannot remove yourself.</Trans>
              ) : m.role === "owner" ? (
                <Trans>An owner cannot be removed. Change their role first.</Trans>
              ) : (
                <Trans>
                  {first} loses access at once; their conversations become unassigned, their replies and notes stay.
                </Trans>
              )}
            </p>
            {removable && (
              <Button variant="outline" onClick={() => setEditing("remove")}>
                <Trans>Remove from workspace…</Trans>
              </Button>
            )}
          </div>
        )}
        {!canManage && (
          <p className="text-[13px] text-ink-quiet">
            {you ? (
              <Trans>You change your name in your profile.</Trans>
            ) : (
              <Trans>{first} changes the name and e-mail in their own account.</Trans>
            )}
          </p>
        )}
      </FactsPane>
      {editing === "title" && <TitleDialog m={m} onClose={close} />}
      {editing === "role" && <RoleDialog m={m} onClose={close} />}
      {editing === "teams" && <TeamsDialog m={m} onClose={close} />}
      {editing === "remove" && <RemoveMember member={m} onClose={close} />}
    </div>
  )
}

const order: Record<Role, number> = { owner: 0, admin: 1, agent: 2 }

export function MemberPage() {
  const { memberId } = useRoute("team-memberId").params
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const status = useMemberStatus()
  const { canManage, isOwner, membership } = useSession()
  const members = useMembers()
  const [editing, setEditing] = useState<Editing>(null)
  const list = (members.data ?? []).toSorted(
    (a, b) => order[a.role] - order[b.role] || (a.name || a.email).localeCompare(b.name || b.email)
  )
  const at = list.findIndex((x) => x.id === memberId)
  const m = list[at]
  const prev = at > 0 ? list[at - 1] : undefined
  const next = at >= 0 && at < list.length - 1 ? list[at + 1] : undefined
  const name = m ? m.name || m.email : undefined
  const you = m?.id === membership.member_id
  const roleLocked = !m || you || (m.role === "owner" && !isOwner)
  const removable = !!m && canManage && !you && m.role !== "owner"
  const online = m && (m.online ? t`Online now` : m.last_active_at ? formatRelative(m.last_active_at, i18n.locale) : "")
  return (
    <SettingsPage
      part="members"
      wide
      back={{ label: <Trans>Team</Trans>, to: "/team" }}
      title={name ?? <Trans>Member</Trans>}
      icon={m && <PersonAvatar name={name ?? ""} src={m.avatar_url} online={m.online && m.availability === "auto"} />}
      meta={m && <Badge variant="secondary">{text.role[m.role]}</Badge>}
      intro={
        m && (
          <span className="flex flex-wrap gap-x-1">
            <bdi>{m.email}</bdi>
            {online && <span>· {m.availability === "away" ? status(m).text : online}</span>}
          </span>
        )
      }
      actions={
        m && (
          <>
            <LinkButton
              to={prev ? `/team/${prev.id}` : "#"}
              variant="outline"
              size="icon"
              aria-label={t`Previous member`}
              aria-disabled={!prev}
              className={!prev ? "pointer-events-none opacity-50" : undefined}
            >
              <ChevronLeftIcon className="rtl:rotate-180" />
            </LinkButton>
            <LinkButton
              to={next ? `/team/${next.id}` : "#"}
              variant="outline"
              size="icon"
              aria-label={t`Next member`}
              aria-disabled={!next}
              className={!next ? "pointer-events-none opacity-50" : undefined}
            >
              <ChevronRightIcon className="rtl:rotate-180" />
            </LinkButton>
            {canManage && (
              <Button
                variant="outline"
                disabled={roleLocked}
                title={
                  you
                    ? t`You cannot change your own role.`
                    : roleLocked
                      ? t`Only an owner can change an owner’s role.`
                      : undefined
                }
                onClick={() => setEditing("role")}
              >
                <Trans>Change role</Trans>
              </Button>
            )}
          </>
        )
      }
      menu={
        removable
          ? [{ label: <Trans>Remove from workspace…</Trans>, danger: true, onSelect: () => setEditing("remove") }]
          : undefined
      }
    >
      <Loaded query={members}>
        {() =>
          m ? (
            <MemberDetail key={m.id} m={m} editing={editing} setEditing={setEditing} />
          ) : (
            <EmptyPage title={<Trans>This member is not in the workspace any more.</Trans>} />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
