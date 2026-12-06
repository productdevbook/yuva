import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { Facts } from "@/components/Facts"
import { PanelDialog } from "@/components/PanelDialog"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { LinkForm } from "@/features/linking/LinkForm"
import { AssignmentFields, capValid, useAssignmentModes } from "@/features/settings/AssignmentFields"
import { ManyField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type Team } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useInboxes, useMembers, useTeams } from "@/lib/workspace"

const changes = (before: string[], after: string[]) => ({
  added: after.filter((x) => !before.includes(x)),
  gone: before.filter((x) => !after.includes(x)),
})

async function saveAccess(team: Team, memberIds: string[], inboxIds: string[]) {
  const members = changes(team.member_ids, memberIds)
  const inboxes = changes(team.inbox_ids, inboxIds)
  const member = (memberId: string) => ({ params: { path: { teamId: team.id, memberId } } })
  const inbox = (inboxId: string) => ({ params: { path: { teamId: team.id, inboxId } } })
  for (const id of members.added) await unwrap(api.PUT("/v1/teams/{teamId}/members/{memberId}", member(id)))
  for (const id of members.gone) await unwrap(api.DELETE("/v1/teams/{teamId}/members/{memberId}", member(id)))
  for (const id of inboxes.added) await unwrap(api.PUT("/v1/teams/{teamId}/inboxes/{inboxId}", inbox(id)))
  for (const id of inboxes.gone) await unwrap(api.DELETE("/v1/teams/{teamId}/inboxes/{inboxId}", inbox(id)))
}

function TeamDialog({ team, remove, onClose }: { team?: Team; remove?: Removal; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const inboxes = useInboxes().data ?? []
  const [made, setMade] = useState(team)
  const [name, setName] = useState(team?.name ?? "")
  const [description, setDescription] = useState(team?.description ?? "")
  const [mode, setMode] = useState(team?.assignment_mode ?? "off")
  const [cap, setCap] = useState(team?.assignment_cap ? String(team.assignment_cap) : "")
  const [memberIds, setMemberIds] = useState(team?.member_ids ?? [])
  const [inboxIds, setInboxIds] = useState(team?.inbox_ids ?? [])
  const save = useChange(async () => {
    const body = { name: name.trim(), description, assignment_mode: mode }
    const saved = made
      ? await unwrap(
          api.PATCH("/v1/teams/{teamId}", {
            params: { path: { teamId: made.id } },
            body: { ...body, assignment_cap: cap === "" ? null : Number(cap) },
          })
        )
      : await unwrap(
          api.POST("/v1/teams", { body: { ...body, ...(cap === "" ? {} : { assignment_cap: Number(cap) }) } })
        )
    setMade(saved)
    await saveAccess(saved, memberIds, inboxIds)
  }, keys.teams(ws))
  return (
    <LinkForm
      title={team ? <Trans>Edit team</Trans> : <Trans>New team</Trans>}
      submit={team ? <Trans>Save</Trans> : <Trans>Create team</Trans>}
      busy={save.isPending}
      ready={!!name.trim() && capValid(cap)}
      remove={remove && team && { ...remove, id: team.id }}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextField
        id="team-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={64}
        placeholder={t`Billing`}
        value={name}
        onChange={setName}
      />
      <TextField
        id="team-description"
        label={<Trans>Description</Trans>}
        maxLength={500}
        value={description}
        onChange={setDescription}
      />
      <ManyField
        id="team-members"
        label={<Trans>Members</Trans>}
        value={memberIds}
        options={members.map((m) => [m.id, memberName(m)])}
        onChange={setMemberIds}
      />
      <ManyField
        id="team-inboxes"
        label={<Trans>Inbox access</Trans>}
        value={inboxIds}
        options={inboxes.map((i) => [i.id, i.name])}
        onChange={setInboxIds}
      />
      <AssignmentFields scope="team" mode={mode} cap={cap} onMode={setMode} onCap={setCap} />
    </LinkForm>
  )
}

function TeamFacts({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t } = useLingui()
  const modes = new Map(useAssignmentModes())
  const who = (useMembers().data ?? []).filter((m) => team.member_ids.includes(m.id)).map(memberName)
  const where = (useInboxes().data ?? []).filter((i) => team.inbox_ids.includes(i.id)).map((i) => i.name)
  return (
    <PanelDialog title={team.name} description={team.description || undefined} onClose={onClose}>
      <Facts
        rows={[
          [t`Members`, who.join(", ") || "–"],
          [t`Inbox access`, where.join(", ") || "–"],
          [t`Automatic assignment`, modes.get(team.assignment_mode)],
        ]}
      />
    </PanelDialog>
  )
}

export function TeamsPage() {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const teams = useTeams()
  const [openId, setOpenId] = useState<string | null>(null)
  const team = teams.data?.find((x) => x.id === openId)
  const close = () => setOpenId(null)
  const remove = useChange(
    (teamId: string) => unwrap(api.DELETE("/v1/teams/{teamId}", { params: { path: { teamId } } })),
    keys.teams(ws)
  )
  const removal: Removal | undefined = canManage
    ? {
        description: (
          <Trans>
            Its members lose the inbox access the team gave them, and its conversations lose the team but keep their
            assignee.
          </Trans>
        ),
        run: remove.mutateAsync,
      }
    : undefined
  const add = canManage && (
    <Button onClick={() => setOpenId("new")}>
      <Trans>New team</Trans>
    </Button>
  )
  return (
    <SettingsPage part="teams" list actions={!!teams.data?.length && add}>
      <Loaded
        query={teams}
        empty={<Trans>Group members, such as billing or support, and give the group its inboxes in one place.</Trans>}
        action={add}
      >
        {(rows) => (
          <SelectList
            label={t`Teams`}
            onOpen={setOpenId}
            rows={rows.map((x) => ({
              id: x.id,
              name: x.name,
              text: x.description,
              end: (
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  <Plural value={x.member_ids.length} one="# member" other="# members" />
                  {" · "}
                  <Plural value={x.inbox_ids.length} one="# inbox" other="# inboxes" />
                </span>
              ),
            }))}
            remove={removal}
          />
        )}
      </Loaded>
      {openId === "new" && <TeamDialog onClose={close} />}
      {team &&
        (canManage ? (
          <TeamDialog key={team.id} team={team} remove={removal} onClose={close} />
        ) : (
          <TeamFacts team={team} onClose={close} />
        ))}
    </SettingsPage>
  )
}
