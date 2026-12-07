import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useParams } from "react-router"

import { EditDialog, EditText } from "@/components/EditDialog"
import { EmptyPage } from "@/components/EmptyPage"
import { PersonAvatar } from "@/components/PersonAvatar"
import { SettingRow } from "@/components/SettingRow"
import { SettingsPart } from "@/components/SettingsPart"
import { useCounts } from "@/features/inbox/queries"
import { useInboxLink } from "@/features/inbox/address"
import { ManyField, PickField } from "@/features/settings/inputs"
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
import { useMembers, useTeams } from "@/lib/workspace"

const TITLE_MAX = 100

type Editing = "title" | "role" | "teams" | "remove" | null

function TitleDialog({ m, onClose }: { m: Member; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [title, setTitle] = useState(m.title)
  const save = useChange(
    () =>
      unwrap(
        api.PATCH("/v1/members/{memberId}", { params: { path: { memberId: m.id } }, body: { title: title.trim() } })
      ),
    keys.members(ws)
  )
  const tooLong = title.trim().length > TITLE_MAX
  return (
    <EditDialog
      title={<Trans>Change the job title</Trans>}
      description={<Trans>Signatures use it as the member's title. Leave it empty to remove it.</Trans>}
      invalid={tooLong}
      errorField="title"
      onSave={save.mutateAsync}
      onClose={onClose}
    >
      <EditText
        id="title"
        label={<Trans>Job title</Trans>}
        hint={<Trans>At most 100 characters.</Trans>}
        problem={tooLong ? t`Shorten the title to 100 characters or fewer.` : undefined}
        optional
        autoFocus
        value={title}
        onChange={setTitle}
      />
    </EditDialog>
  )
}

function RoleDialog({ m, onClose }: { m: Member; onClose: () => void }) {
  const text = useEnumText()
  const hint = useRoleHint()
  const { workspaceId: ws, isOwner } = useSession()
  const [role, setRole] = useState<Role>(m.role)
  const save = useChange(
    () => unwrap(api.PATCH("/v1/members/{memberId}", { params: { path: { memberId: m.id } }, body: { role } })),
    keys.members(ws)
  )
  return (
    <EditDialog
      title={<Trans>Change the role</Trans>}
      description={<Trans>The role decides what this member can see and manage.</Trans>}
      onSave={save.mutateAsync}
      onClose={onClose}
    >
      <PickField<Role>
        id="role"
        label={<Trans>Role</Trans>}
        hint={hint[role]}
        value={role}
        options={ROLES.filter((r) => isOwner || r !== "owner").map((r) => [r, text.role[r]])}
        onChange={setRole}
      />
    </EditDialog>
  )
}

function TeamsDialog({ m, onClose }: { m: Member; onClose: () => void }) {
  const { workspaceId: ws } = useSession()
  const teams = useTeams().data ?? []
  const before = teams.filter((x) => x.member_ids.includes(m.id)).map((x) => x.id)
  const [chosen, setChosen] = useState(before)
  const save = useChange(async () => {
    const path = (teamId: string) => ({ params: { path: { teamId, memberId: m.id } } })
    for (const id of chosen.filter((x) => !before.includes(x)))
      await unwrap(api.PUT("/v1/teams/{teamId}/members/{memberId}", path(id)))
    for (const id of before.filter((x) => !chosen.includes(x)))
      await unwrap(api.DELETE("/v1/teams/{teamId}/members/{memberId}", path(id)))
  }, keys.teams(ws))
  return (
    <EditDialog
      title={<Trans>Change the teams</Trans>}
      description={<Trans>Teams give their members the inboxes they are granted.</Trans>}
      onSave={save.mutateAsync}
      onClose={onClose}
    >
      <ManyField
        id="teams"
        label={<Trans>Teams</Trans>}
        list
        value={chosen}
        options={teams.map((x) => [x.id, x.name])}
        onChange={setChosen}
      />
    </EditDialog>
  )
}

function MemberDetail({ m }: { m: Member }) {
  const { t } = useLingui()
  const text = useEnumText()
  const hint = useRoleHint()
  const { canManage, isOwner, membership } = useSession()
  const inboxLink = useInboxLink()
  const teams = useTeams().data ?? []
  const assigned = useCounts().data?.assignees.find((a) => a.id === m.id)?.count ?? 0
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)
  const you = m.id === membership.member_id
  const name = m.name || m.email
  const ownersOnly = m.role === "owner" && !isOwner
  const roleLocked = you || ownersOnly
  const memberTeams = teams.filter((x) => x.member_ids.includes(m.id)).map((x) => x.name)
  const ownAccount = t`${name} changes this in their own account.`
  return (
    <>
      <SettingsPart rows title={<Trans>Profile</Trans>}>
        <SettingRow name={<Trans>Name</Trans>} description={ownAccount} value={m.name} empty={t`Not set`} />
        <SettingRow name={<Trans>E-mail</Trans>} description={ownAccount} value={<bdi>{m.email}</bdi>} />
        <SettingRow
          name={<Trans>Job title</Trans>}
          description={<Trans>Signatures use it as the member's title.</Trans>}
          value={m.title}
          empty={t`Not set`}
          flash={m.title}
          action={
            you || canManage
              ? { label: m.title ? <Trans>Edit</Trans> : <Trans>Add</Trans>, onClick: () => setEditing("title") }
              : undefined
          }
        />
      </SettingsPart>
      <SettingsPart rows title={<Trans>Access</Trans>}>
        <SettingRow
          name={<Trans>Role</Trans>}
          description={
            you
              ? t`You cannot change your own role.`
              : ownersOnly
                ? t`Only an owner can change an owner's role.`
                : canManage
                  ? hint[m.role]
                  : t`Owners and admins change roles.`
          }
          value={text.role[m.role]}
          flash={m.role}
          action={
            canManage && !roleLocked ? { label: <Trans>Change</Trans>, onClick: () => setEditing("role") } : undefined
          }
        />
        <SettingRow
          name={<Trans>Teams</Trans>}
          description={<Trans>Teams group members and give them inboxes.</Trans>}
          value={memberTeams.join(", ")}
          empty={t`None`}
          flash={memberTeams.join(",")}
          action={canManage ? { label: <Trans>Change</Trans>, onClick: () => setEditing("teams") } : undefined}
        />
        <SettingRow
          name={<Trans>Assigned conversations</Trans>}
          description={<Trans>Open conversations this member is assigned to.</Trans>}
          value={assigned}
          to={inboxLink({ assignee: m.id })}
        />
      </SettingsPart>
      {canManage && <MemberAddresses member={m} />}
      {canManage && (
        <SettingsPart rows danger title={<Trans>Danger zone</Trans>}>
          <SettingRow
            name={<Trans>Remove from the workspace</Trans>}
            description={
              you
                ? t`You cannot remove yourself.`
                : m.role === "owner"
                  ? t`An owner cannot be removed. Change their role first.`
                  : t`They lose access at once; their assigned conversations become unassigned.`
            }
            danger
            action={
              !you && m.role !== "owner"
                ? { label: <Trans>Remove…</Trans>, onClick: () => setEditing("remove") }
                : undefined
            }
          />
        </SettingsPart>
      )}
      {editing === "title" && <TitleDialog m={m} onClose={close} />}
      {editing === "role" && <RoleDialog m={m} onClose={close} />}
      {editing === "teams" && <TeamsDialog m={m} onClose={close} />}
      {editing === "remove" && <RemoveMember member={m} onClose={close} />}
    </>
  )
}

export function MemberPage() {
  const { memberId } = useParams()
  const { i18n } = useLingui()
  const text = useEnumText()
  const members = useMembers()
  const m = members.data?.find((x) => x.id === memberId)
  const name = m && (m.name || m.email)
  const role = m && text.role[m.role]
  const since = m && formatDate(m.created_at, i18n.locale)
  return (
    <SettingsPage
      part="members"
      back={{ label: <Trans>Members</Trans>, to: "/team" }}
      title={name ?? <Trans>Member</Trans>}
      avatar={name ? <PersonAvatar name={name} size="lg" /> : undefined}
      meta={
        m && (
          <Trans>
            {role} · member since {since}
          </Trans>
        )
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
    </SettingsPage>
  )
}
