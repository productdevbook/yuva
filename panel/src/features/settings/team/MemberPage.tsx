import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, DangerCard, SaveCard } from "@/components/SettingsCard"
import { CheckList, KeyValues, Optional, RadioList } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { MemberAddresses } from "@/features/settings/team/MemberAddresses"
import { RemoveMember } from "@/features/settings/team/RemoveMember"
import { useRoleHint } from "@/features/settings/team/useMemberStatus"
import { api, unwrap, type Member, type Role } from "@/lib/api"
import { ROLES, useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useMembers, useTeams } from "@/lib/workspace"

function useUpdateMember(m: Member) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { role?: Role; title?: string }) =>
      unwrap(api.PATCH("/v1/members/{memberId}", { params: { path: { memberId: m.id } }, body })),
    keys.members(ws)
  )
}

function TitleCard({ m, first }: { m: Member; first: string }) {
  const save = useUpdateMember(m)
  const [title, setTitle] = useState(m.title)
  const name = m.name || m.email
  return (
    <SaveCard
      title={
        <>
          <Trans>Job title</Trans> <Optional />
        </>
      }
      text={
        <Trans>
          Shown next to {first}’s name in signatures: “{name} · {title}”.
        </Trans>
      }
      note={<Trans>Up to 100 characters.</Trans>}
      changed={title.trim() !== m.title}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ title: title.trim() })}
    >
      <TextField
        id="member-title"
        label={<span className="sr-only">{<Trans>Job title</Trans>}</span>}
        maxLength={100}
        className="max-w-[400px]"
        value={title}
        onChange={setTitle}
      />
    </SaveCard>
  )
}

function RoleCard({ m, first }: { m: Member; first: string }) {
  const { t } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { isOwner, membership } = useSession()
  const save = useUpdateMember(m)
  const [role, setRole] = useState(m.role)
  const you = m.id === membership.member_id
  const locked = you || (m.role === "owner" && !isOwner)
  return (
    <SaveCard
      title={<Trans>Role</Trans>}
      text={<Trans>What {first} sees and manages.</Trans>}
      note={
        you ? (
          <Trans>You cannot change your own role.</Trans>
        ) : locked ? (
          <Trans>Only an owner can change an owner’s role.</Trans>
        ) : (
          <Trans>The change takes effect at once.</Trans>
        )
      }
      changed={role !== m.role}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ role })}
    >
      <RadioList<Role>
        id="member-role"
        label={t`Role`}
        value={role}
        disabled={locked}
        onChange={setRole}
        options={ROLES.toReversed().map((r) => ({
          value: r,
          title: text.role[r],
          hint: r === "owner" && !isOwner ? t`Only an owner can make someone an owner.` : hint[r],
          disabled: r === "owner" && !isOwner,
        }))}
      />
    </SaveCard>
  )
}

function TeamsCard({ m, first }: { m: Member; first: string }) {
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
  if (teams.length === 0) return null
  const same = picked.length === mine.length && picked.every((id) => mine.includes(id))
  return (
    <SaveCard
      title={<Trans>Teams</Trans>}
      text={<Trans>{first} sees the inboxes of the chosen teams.</Trans>}
      note={<Plural value={picked.length} _0="No team chosen." one="# team chosen." other="# teams chosen." />}
      changed={!same}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate()}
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
    </SaveCard>
  )
}

function MemberDetail({ m }: { m: Member }) {
  const { t, i18n } = useLingui()
  const { canManage, membership } = useSession()
  const [removing, setRemoving] = useState(false)
  const name = m.name || m.email
  const first = name.split(" ")[0]
  const you = membership.member_id === m.id
  const removable = canManage && !you && m.role !== "owner"
  return (
    <>
      {canManage && <TitleCard key={m.title} m={m} first={first} />}
      {canManage && <RoleCard key={m.role} m={m} first={first} />}
      {canManage && <TeamsCard m={m} first={first} />}
      {canManage && <MemberAddresses member={m} />}
      <Card
        title={<Trans>Account</Trans>}
        foot={
          <p>
            {you ? (
              <Trans>You change your name in your profile; the e-mail address does not change.</Trans>
            ) : (
              <Trans>{first} changes the name and e-mail in their own account.</Trans>
            )}
          </p>
        }
      >
        <KeyValues
          rows={[
            [t`Name`, name],
            [t`E-mail`, <bdi key="e">{m.email}</bdi>],
            ...(m.title && !canManage ? [[t`Job title`, m.title] as [string, string]] : []),
            [t`Joined`, formatDate(m.created_at, i18n.locale)],
          ]}
        />
      </Card>
      {canManage && (
        <DangerCard
          title={<Trans>Remove from the workspace</Trans>}
          text={
            you ? (
              <Trans>You cannot remove yourself.</Trans>
            ) : m.role === "owner" ? (
              <Trans>An owner cannot be removed. Change their role first.</Trans>
            ) : (
              <Trans>
                {first} loses access at once. Conversations assigned to them become unassigned; their replies and notes
                stay. If they own a personal mailbox, you choose what happens to it.
              </Trans>
            )
          }
          note={removable && <Trans>This cannot be undone; you can invite {first} again later.</Trans>}
          action={
            removable && (
              <Button variant="destructive" size="sm" onClick={() => setRemoving(true)}>
                <Trans>Remove {first}…</Trans>
              </Button>
            )
          }
        />
      )}
      {removing && <RemoveMember member={m} onClose={() => setRemoving(false)} />}
    </>
  )
}

export function MemberPage() {
  const { memberId } = useRoute("team-memberId").params
  const { i18n } = useLingui()
  const text = useEnumText()
  const { canManage, membership } = useSession()
  const members = useMembers()
  const m = members.data?.find((x) => x.id === memberId)
  const name = m ? m.name || m.email : undefined
  const removable = !!m && canManage && m.id !== membership.member_id && m.role !== "owner"
  const [removing, setRemoving] = useState(false)
  const since =
    m && new Intl.DateTimeFormat(i18n.locale, { month: "long", year: "numeric" }).format(new Date(m.created_at))
  return (
    <SettingsPage
      part="members"
      back={{ label: <Trans>Members</Trans>, to: "/team" }}
      title={name ?? <Trans>Member</Trans>}
      icon={m && <PersonAvatar name={m.name || m.email} online={m.online && m.availability === "auto"} size="lg" />}
      intro={
        m && (
          <Trans>
            {text.role[m.role]} · member since {since}
          </Trans>
        )
      }
      meta={m && <Badge variant="outline">{text.role[m.role]}</Badge>}
      actions={
        m && (
          <LinkButton to={`/inbox?assignee=${m.id}`} variant="outline">
            <Trans>Assigned conversations</Trans>
          </LinkButton>
        )
      }
      menu={
        removable
          ? [{ label: <Trans>Remove from workspace…</Trans>, danger: true, onSelect: () => setRemoving(true) }]
          : undefined
      }
    >
      <Loaded query={members}>
        {() =>
          m ? (
            <MemberDetail key={m.id} m={m} />
          ) : (
            <EmptyPage title={<Trans>This member is not in the workspace any more.</Trans>} />
          )
        }
      </Loaded>
      {removing && m && <RemoveMember member={m} onClose={() => setRemoving(false)} />}
    </SettingsPage>
  )
}
