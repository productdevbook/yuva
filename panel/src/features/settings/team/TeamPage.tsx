import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"

import { ConfirmDialog } from "@/components/ConfirmDialog"
import { EditArea, EditDialog, EditText } from "@/components/EditDialog"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingRow } from "@/components/SettingRow"
import { SettingsPart } from "@/components/SettingsPart"
import { capValid, useAssignmentModes } from "@/features/settings/AssignmentFields"
import { ManyField, PickField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type AssignmentMode, type Team } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { memberName, useInboxes, useMembers, useTeams } from "@/lib/workspace"

const NAME_MAX = 64
const DESCRIPTION_MAX = 500
const CAP_MAX = 500

type Editing = "name" | "description" | "mode" | "cap" | "members" | "inboxes" | "delete" | null

function useTeamPatch(team: Team) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { name?: string; description?: string; assignment_mode?: AssignmentMode; assignment_cap?: number | null }) =>
      unwrap(api.PATCH("/v1/teams/{teamId}", { params: { path: { teamId: team.id } }, body })),
    keys.teams(ws)
  )
}

function NameDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t } = useLingui()
  const [name, setName] = useState(team.name)
  const patch = useTeamPatch(team)
  const value = name.trim()
  const problem = !value
    ? t`Enter a name for the team.`
    : value.length > NAME_MAX
      ? t`Shorten the name to 64 characters or fewer.`
      : undefined
  return (
    <EditDialog
      title={<Trans>Change the name</Trans>}
      description={<Trans>The name is unique in the workspace.</Trans>}
      invalid={!!problem}
      errorField="name"
      onSave={() => patch.mutateAsync({ name: value })}
      onClose={onClose}
    >
      <EditText id="name" label={<Trans>Name</Trans>} problem={problem} autoFocus value={name} onChange={setName} />
    </EditDialog>
  )
}

function DescriptionDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t } = useLingui()
  const [description, setDescription] = useState(team.description)
  const patch = useTeamPatch(team)
  const tooLong = description.length > DESCRIPTION_MAX
  return (
    <EditDialog
      title={team.description ? <Trans>Change the description</Trans> : <Trans>Add a description</Trans>}
      description={<Trans>One or two sentences on what this team handles.</Trans>}
      invalid={tooLong}
      errorField="description"
      onSave={() => patch.mutateAsync({ description: description.trim() })}
      onClose={onClose}
    >
      <EditArea
        id="description"
        label={<Trans>Description</Trans>}
        hint={<Trans>At most 500 characters.</Trans>}
        problem={tooLong ? t`Shorten the description to 500 characters or fewer.` : undefined}
        optional
        autoFocus
        value={description}
        onChange={setDescription}
      />
    </EditDialog>
  )
}

function ModeDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const modes = useAssignmentModes()
  const [mode, setMode] = useState<AssignmentMode>(team.assignment_mode)
  const patch = useTeamPatch(team)
  return (
    <EditDialog
      title={<Trans>Change the assignment method</Trans>}
      description={
        <Trans>Used for conversations given to this team without a member. Only team members are considered.</Trans>
      }
      onSave={() => patch.mutateAsync({ assignment_mode: mode })}
      onClose={onClose}
    >
      <PickField id="mode" label={<Trans>Method</Trans>} value={mode} options={modes} onChange={setMode} />
    </EditDialog>
  )
}

function CapDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t } = useLingui()
  const [cap, setCap] = useState(team.assignment_cap ? String(team.assignment_cap) : "")
  const patch = useTeamPatch(team)
  return (
    <EditDialog
      title={<Trans>Change the limit per member</Trans>}
      description={<Trans>Assigning by hand ignores the limit.</Trans>}
      invalid={!capValid(cap)}
      errorField="cap"
      onSave={() => patch.mutateAsync({ assignment_cap: cap === "" ? null : Number(cap) })}
      onClose={onClose}
    >
      <EditText
        id="cap"
        label={<Trans>Most open conversations per member</Trans>}
        hint={<Trans>Leave empty for no limit.</Trans>}
        problem={capValid(cap) ? undefined : t`Enter a whole number from 1 to ${CAP_MAX}, or leave it empty.`}
        type="number"
        inputMode="numeric"
        placeholder={t`No limit`}
        autoFocus
        value={cap}
        onChange={setCap}
      />
    </EditDialog>
  )
}

function AddDialog({ team, kind, onClose }: { team: Team; kind: "members" | "inboxes"; onClose: () => void }) {
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const inboxes = useInboxes().data ?? []
  const [chosen, setChosen] = useState<string[]>([])
  const save = useChange(async () => {
    for (const id of chosen) {
      if (kind === "members")
        await unwrap(
          api.PUT("/v1/teams/{teamId}/members/{memberId}", { params: { path: { teamId: team.id, memberId: id } } })
        )
      else
        await unwrap(
          api.PUT("/v1/teams/{teamId}/inboxes/{inboxId}", { params: { path: { teamId: team.id, inboxId: id } } })
        )
    }
  }, keys.teams(ws))
  const options =
    kind === "members"
      ? members.filter((m) => !team.member_ids.includes(m.id)).map((m) => [m.id, memberName(m)] as const)
      : inboxes.filter((i) => !team.inbox_ids.includes(i.id)).map((i) => [i.id, i.name] as const)
  return (
    <EditDialog
      title={kind === "members" ? <Trans>Add members</Trans> : <Trans>Add inboxes</Trans>}
      description={
        kind === "members" ? (
          <Trans>They join the team and get the inbox access it has.</Trans>
        ) : (
          <Trans>The team's members get access to these inboxes.</Trans>
        )
      }
      invalid={chosen.length === 0}
      onSave={save.mutateAsync}
      onClose={onClose}
    >
      <ManyField
        id={`add-${kind}`}
        label={kind === "members" ? <Trans>Members</Trans> : <Trans>Inboxes</Trans>}
        list
        value={chosen}
        options={options}
        onChange={setChosen}
        hint={options.length === 0 ? <Trans>Nothing left to add.</Trans> : undefined}
      />
    </EditDialog>
  )
}

function TeamDetail({ team }: { team: Team }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws, canManage } = useSession()
  const modes = new Map(useAssignmentModes())
  const text = useEnumText()
  const errorText = useErrorText()
  const members = useMembers().data ?? []
  const inboxes = useInboxes().data ?? []
  const [editing, setEditing] = useState<Editing>(null)
  const close = () => setEditing(null)
  const refresh = keys.teams(ws)
  const takeMember = useChange(
    (memberId: string) =>
      unwrap(api.DELETE("/v1/teams/{teamId}/members/{memberId}", { params: { path: { teamId: team.id, memberId } } })),
    refresh
  )
  const takeInbox = useChange(
    (inboxId: string) =>
      unwrap(api.DELETE("/v1/teams/{teamId}/inboxes/{inboxId}", { params: { path: { teamId: team.id, inboxId } } })),
    refresh
  )
  const drop = useChange(
    () => unwrap(api.DELETE("/v1/teams/{teamId}", { params: { path: { teamId: team.id } } })),
    refresh
  )
  const who = team.member_ids.flatMap((id) => members.find((m) => m.id === id) ?? [])
  const where = team.inbox_ids.flatMap((id) => inboxes.find((i) => i.id === id) ?? [])
  const managers = t`Owners and admins change this.`
  return (
    <>
      <SettingsPart rows title={<Trans>General</Trans>}>
        <SettingRow
          name={<Trans>Name</Trans>}
          description={<Trans>How the team is named in assignment and filters.</Trans>}
          value={team.name}
          flash={team.name}
          action={canManage ? { label: <Trans>Edit</Trans>, onClick: () => setEditing("name") } : undefined}
        />
        <SettingRow
          name={<Trans>Description</Trans>}
          description={canManage ? t`What this team handles.` : managers}
          value={team.description}
          empty={t`Not set`}
          flash={team.description}
          action={
            canManage
              ? {
                  label: team.description ? <Trans>Edit</Trans> : <Trans>Add</Trans>,
                  onClick: () => setEditing("description"),
                }
              : undefined
          }
        />
      </SettingsPart>
      <SettingsPart rows title={<Trans>Automatic assignment</Trans>}>
        <SettingRow
          name={<Trans>Method</Trans>}
          description={<Trans>How conversations given to the team without a member are handed out.</Trans>}
          value={modes.get(team.assignment_mode)}
          flash={team.assignment_mode}
          action={canManage ? { label: <Trans>Change</Trans>, onClick: () => setEditing("mode") } : undefined}
        />
        {team.assignment_mode !== "off" && (
          <SettingRow
            name={<Trans>Limit per member</Trans>}
            description={<Trans>The most open conversations a member gets from this pool, from 1 to 500.</Trans>}
            value={team.assignment_cap}
            empty={t`No limit`}
            flash={team.assignment_cap}
            action={
              canManage
                ? {
                    label: team.assignment_cap ? <Trans>Edit</Trans> : <Trans>Add</Trans>,
                    onClick: () => setEditing("cap"),
                  }
                : undefined
            }
          />
        )}
      </SettingsPart>
      <SettingsPart rows title={<Trans>Members</Trans>} text={<Trans>Adding and removing take effect at once.</Trans>}>
        {who.length === 0 && (
          <SettingRow
            name={<Trans>Members</Trans>}
            description={<Trans>Nobody is in this team yet.</Trans>}
            empty={t`None`}
          />
        )}
        {who.map((m) => (
          <SettingRow
            key={m.id}
            name={memberName(m)}
            description={text.role[m.role]}
            action={
              canManage
                ? {
                    label: <Trans>Remove</Trans>,
                    disabled: takeMember.isPending,
                    onClick: () => takeMember.mutate(m.id),
                  }
                : undefined
            }
          />
        ))}
        {canManage && (
          <SettingRow
            name={<Trans>Add members</Trans>}
            description={<Trans>Choose who joins this team.</Trans>}
            action={{ label: <Trans>Add</Trans>, onClick: () => setEditing("members") }}
          />
        )}
        <ErrorAlert error={takeMember.error} />
      </SettingsPart>
      <SettingsPart
        rows
        title={<Trans>Inboxes</Trans>}
        text={
          <Trans>
            The team's members see the conversations of these inboxes. Adding and removing take effect at once.
          </Trans>
        }
      >
        {where.length === 0 && (
          <SettingRow
            name={<Trans>Inboxes</Trans>}
            description={<Trans>The team has no inbox yet.</Trans>}
            empty={t`None`}
          />
        )}
        {where.map((i) => (
          <SettingRow
            key={i.id}
            name={i.name}
            description={<Trans>Members of this team can see it.</Trans>}
            action={
              canManage
                ? { label: <Trans>Remove</Trans>, disabled: takeInbox.isPending, onClick: () => takeInbox.mutate(i.id) }
                : undefined
            }
          />
        ))}
        {canManage && (
          <SettingRow
            name={<Trans>Add inboxes</Trans>}
            description={<Trans>Choose which inboxes the team can see.</Trans>}
            action={{ label: <Trans>Add</Trans>, onClick: () => setEditing("inboxes") }}
          />
        )}
        <ErrorAlert error={takeInbox.error} />
      </SettingsPart>
      {canManage && (
        <SettingsPart rows danger title={<Trans>Danger zone</Trans>}>
          <SettingRow
            name={<Trans>Delete the team</Trans>}
            description={<Trans>Its members lose the inbox access the team gave them.</Trans>}
            danger
            action={{ label: <Trans>Delete…</Trans>, onClick: () => setEditing("delete") }}
          />
        </SettingsPart>
      )}
      {editing === "name" && <NameDialog team={team} onClose={close} />}
      {editing === "description" && <DescriptionDialog team={team} onClose={close} />}
      {editing === "mode" && <ModeDialog team={team} onClose={close} />}
      {editing === "cap" && <CapDialog team={team} onClose={close} />}
      {(editing === "members" || editing === "inboxes") && <AddDialog team={team} kind={editing} onClose={close} />}
      {editing === "delete" && (
        <ConfirmDialog
          request={{
            title: <Trans>Delete {team.name}?</Trans>,
            description: (
              <Trans>
                Its members lose the inbox access the team gave them, and its conversations lose the team but keep their
                assignee.
              </Trans>
            ),
            confirm: <Trans>Delete</Trans>,
            run: () =>
              drop.mutateAsync().then(
                () => navigate("/team/teams", { replace: true }),
                (err: unknown) => toast(errorText(err))
              ),
          }}
          onClose={close}
        />
      )}
    </>
  )
}

export function TeamPage() {
  const { teamId } = useParams()
  const teams = useTeams()
  const team = teams.data?.find((x) => x.id === teamId)
  return (
    <SettingsPage
      part="teams"
      back={{ label: <Trans>Teams</Trans>, to: "/team/teams" }}
      title={team?.name ?? <Trans>Team</Trans>}
    >
      <Loaded query={teams}>
        {() =>
          team ? (
            <TeamDetail key={team.id} team={team} />
          ) : (
            <EmptyPage title={<Trans>This team does not exist any more.</Trans>} />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
