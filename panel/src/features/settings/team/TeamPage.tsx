import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"

import { ConfirmDialog } from "@/components/ConfirmDialog"
import { useEditing } from "@/components/editing"
import { EditArea, EditChoice, EditPick, EditText, InlineEdit } from "@/components/InlineEdit"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingRow } from "@/components/SettingRow"
import { SettingsPart } from "@/components/SettingsPart"
import { capValid, useAssignmentModes } from "@/features/settings/AssignmentFields"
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

function useTeamPatch(team: Team) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: { name?: string; description?: string; assignment_mode?: AssignmentMode; assignment_cap?: number | null }) =>
      unwrap(api.PATCH("/v1/teams/{teamId}", { params: { path: { teamId: team.id } }, body })),
    keys.teams(ws)
  )
}

function NameEdit({ team }: { team: Team }) {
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
    <InlineEdit
      invalid={!!problem}
      dirty={name !== team.name}
      errorField="name"
      onSave={() => patch.mutateAsync({ name: value })}
    >
      <EditText
        id="name"
        label={<Trans>Name</Trans>}
        hint={<Trans>The name is unique in the workspace.</Trans>}
        problem={problem}
        value={name}
        onChange={setName}
      />
    </InlineEdit>
  )
}

function DescriptionEdit({ team }: { team: Team }) {
  const { t } = useLingui()
  const [description, setDescription] = useState(team.description)
  const patch = useTeamPatch(team)
  const tooLong = description.length > DESCRIPTION_MAX
  return (
    <InlineEdit
      invalid={tooLong}
      dirty={description !== team.description}
      errorField="description"
      onSave={() => patch.mutateAsync({ description: description.trim() })}
    >
      <EditArea
        id="description"
        label={<Trans>Description</Trans>}
        hint={<Trans>At most 500 characters.</Trans>}
        problem={tooLong ? t`Shorten the description to 500 characters or fewer.` : undefined}
        optional
        value={description}
        onChange={setDescription}
      />
    </InlineEdit>
  )
}

function ModeEdit({ team }: { team: Team }) {
  const { t } = useLingui()
  const modes = useAssignmentModes()
  const [mode, setMode] = useState<AssignmentMode>(team.assignment_mode)
  const patch = useTeamPatch(team)
  return (
    <InlineEdit dirty={mode !== team.assignment_mode} onSave={() => patch.mutateAsync({ assignment_mode: mode })}>
      <EditChoice
        id="mode"
        label={t`Method`}
        value={mode}
        options={modes.map(([value, title]) => ({ value, title }))}
        onChange={setMode}
      />
    </InlineEdit>
  )
}

function CapEdit({ team }: { team: Team }) {
  const { t } = useLingui()
  const before = team.assignment_cap ? String(team.assignment_cap) : ""
  const [cap, setCap] = useState(before)
  const patch = useTeamPatch(team)
  return (
    <InlineEdit
      invalid={!capValid(cap)}
      dirty={cap !== before}
      errorField="cap"
      onSave={() => patch.mutateAsync({ assignment_cap: cap === "" ? null : Number(cap) })}
    >
      <EditText
        id="cap"
        label={<Trans>Most open conversations per member</Trans>}
        hint={<Trans>Leave empty for no limit. Assigning by hand ignores the limit.</Trans>}
        problem={capValid(cap) ? undefined : t`Enter a whole number from 1 to ${CAP_MAX}, or leave it empty.`}
        type="number"
        inputMode="numeric"
        placeholder={t`No limit`}
        value={cap}
        onChange={setCap}
      />
    </InlineEdit>
  )
}

function AddEdit({ team, kind }: { team: Team; kind: "members" | "inboxes" }) {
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
    <InlineEdit
      invalid={chosen.length === 0}
      dirty={chosen.length > 0}
      submit={<Trans>Add</Trans>}
      onSave={save.mutateAsync}
    >
      <EditPick
        id={`add-${kind}`}
        label={kind === "members" ? <Trans>Members</Trans> : <Trans>Inboxes</Trans>}
        value={chosen}
        options={options}
        empty={<Trans>Nothing left to add.</Trans>}
        onChange={setChosen}
      />
    </InlineEdit>
  )
}

const ADD_MEMBERS = "add-members"

function AddMemberAction() {
  const editing = useEditing()
  return (
    <Button
      onClick={() => {
        editing.request(ADD_MEMBERS)
        setTimeout(() => document.getElementById(ADD_MEMBERS)?.scrollIntoView({ block: "center", behavior: "smooth" }))
      }}
    >
      <Trans>Add member</Trans>
    </Button>
  )
}

function TeamDetail({ team, onDelete }: { team: Team; onDelete: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const modes = new Map(useAssignmentModes())
  const text = useEnumText()
  const members = useMembers().data ?? []
  const inboxes = useInboxes().data ?? []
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
          edit={canManage ? { label: <Trans>Edit</Trans>, render: () => <NameEdit team={team} /> } : undefined}
        />
        <SettingRow
          name={<Trans>Description</Trans>}
          description={canManage ? t`What this team handles.` : managers}
          value={team.description}
          empty={t`Not set`}
          flash={team.description}
          edit={
            canManage
              ? {
                  label: team.description ? <Trans>Edit</Trans> : <Trans>Add</Trans>,
                  render: () => <DescriptionEdit team={team} />,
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
          edit={canManage ? { label: <Trans>Change</Trans>, render: () => <ModeEdit team={team} /> } : undefined}
        />
        {team.assignment_mode !== "off" && (
          <SettingRow
            name={<Trans>Limit per member</Trans>}
            description={<Trans>The most open conversations a member gets from this pool, from 1 to 500.</Trans>}
            value={team.assignment_cap}
            empty={t`No limit`}
            flash={team.assignment_cap}
            edit={
              canManage
                ? {
                    label: team.assignment_cap ? <Trans>Edit</Trans> : <Trans>Add</Trans>,
                    render: () => <CapEdit team={team} />,
                  }
                : undefined
            }
          />
        )}
      </SettingsPart>
      <SettingsPart
        rows
        title={<Trans>Members</Trans>}
        text={
          who.length === 0 ? (
            <Trans>Nobody is in this team yet.</Trans>
          ) : (
            <Trans>Adding and removing take effect at once.</Trans>
          )
        }
      >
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
            rowId={ADD_MEMBERS}
            edit={{ label: <Trans>Add</Trans>, render: () => <AddEdit team={team} kind="members" /> }}
          />
        )}
        <ErrorAlert error={takeMember.error} />
      </SettingsPart>
      <SettingsPart
        rows
        title={<Trans>Inboxes</Trans>}
        text={
          where.length === 0 ? (
            <Trans>The team has no inbox yet.</Trans>
          ) : (
            <Trans>
              The team's members see the conversations of these inboxes. Adding and removing take effect at once.
            </Trans>
          )
        }
      >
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
            edit={{ label: <Trans>Add</Trans>, render: () => <AddEdit team={team} kind="inboxes" /> }}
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
            action={{ label: <Trans>Delete…</Trans>, onClick: onDelete }}
          />
        </SettingsPart>
      )}
    </>
  )
}

export function TeamPage() {
  const { teamId } = useParams()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const { workspaceId: ws, canManage } = useSession()
  const teams = useTeams()
  const team = teams.data?.find((x) => x.id === teamId)
  const [deleting, setDeleting] = useState(false)
  const drop = useChange(
    (id: string) => unwrap(api.DELETE("/v1/teams/{teamId}", { params: { path: { teamId: id } } })),
    keys.teams(ws)
  )
  const members = team?.member_ids.length ?? 0
  const inboxes = team?.inbox_ids.length ?? 0
  return (
    <SettingsPage
      part="teams"
      back={{ label: <Trans>Teams</Trans>, to: "/team/teams" }}
      title={team?.name ?? <Trans>Team</Trans>}
      badges={
        team && (
          <>
            <Badge variant="secondary">
              <Plural value={members} one="# member" other="# members" />
            </Badge>
            <Badge variant="secondary">
              <Plural value={inboxes} one="# inbox" other="# inboxes" />
            </Badge>
          </>
        )
      }
      actions={team && canManage ? <AddMemberAction /> : undefined}
      menu={
        team && canManage
          ? [{ label: <Trans>Delete the team…</Trans>, danger: true, onSelect: () => setDeleting(true) }]
          : undefined
      }
    >
      <Loaded query={teams}>
        {() =>
          team ? (
            <TeamDetail key={team.id} team={team} onDelete={() => setDeleting(true)} />
          ) : (
            <EmptyPage title={<Trans>This team does not exist any more.</Trans>} />
          )
        }
      </Loaded>
      {deleting && team && (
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
              drop.mutateAsync(team.id).then(
                () => navigate("/team/teams", { replace: true }),
                (err: unknown) => toast(errorText(err))
              ),
          }}
          onClose={() => setDeleting(false)}
        />
      )}
    </SettingsPage>
  )
}
