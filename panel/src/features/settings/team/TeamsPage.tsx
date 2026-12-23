import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link, useRouter } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { ApiError, api, unwrap } from "@/lib/api"
import { ListEmpty } from "@/components/List"
import { SettingCard, SettingLine } from "@/components/SettingRow"
import { Optional } from "@/components/SettingsBlocks"
import { LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { InviteButton } from "@/features/settings/team/InvitesPage"
import { TeamTabs } from "@/features/settings/team/TeamTabs"
import { useAddress } from "@/hooks/use-address"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useMembers, useTeams } from "@/lib/workspace"

function NewTeam({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { workspaceId: ws } = useSession()
  const teams = useTeams().data ?? []
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [touched, setTouched] = useState(false)
  const create = useChange(
    () => unwrap(api.POST("/v1/teams", { body: { name: name.trim(), description: description.trim() } })),
    keys.teams(ws)
  )
  const taken = teams.some((x) => x.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase())
  const conflict = create.error instanceof ApiError && create.error.status === 409
  return (
    <LinkForm
      title={t`New team`}
      description={<Trans>You set its members, inboxes and automatic assignment on the team’s page.</Trans>}
      submit={<Trans>Create team</Trans>}
      busy={create.isPending}
      ready={!!name.trim() && !taken}
      error={conflict ? undefined : create.error}
      onClose={onClose}
      onSubmit={() => create.mutate(undefined, { onSuccess: (team) => void navigate(`/team/teams/${team.id}`) })}
    >
      <TextField
        id="team-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={64}
        placeholder={t`Billing`}
        error={((touched && taken) || conflict) && <Trans>There is already a team with this name.</Trans>}
        value={name}
        onBlur={() => setTouched(true)}
        onChange={setName}
      />
      <TextField
        id="team-description"
        label={
          <>
            <Trans>Description</Trans> <Optional />
          </>
        }
        maxLength={500}
        value={description}
        onChange={setDescription}
      />
    </LinkForm>
  )
}

export function TeamsPage() {
  const { t } = useLingui()
  const { canManage, membership } = useSession()
  const teams = useTeams()
  const members = useMembers().data ?? []
  const { params, set } = useAddress()
  const adding = canManage && params.has("new")
  const name = membership.workspace.name
  return (
    <SettingsPage
      part="teams"
      page="Team"
      title={t`Team`}
      wide
      intro={<Trans>The people who work in {name} and their teams.</Trans>}
      nav={<TeamTabs current="teams" />}
      actions={canManage && <InviteButton />}
    >
      {adding && <NewTeam onClose={() => set({ new: "" })} />}
      <Loaded query={teams}>
        {(rows) => (
          <SettingCard label={t`Teams`}>
            {rows.length === 0 ? (
              <ListEmpty
                title={<Trans>No teams yet</Trans>}
                text={
                  <Trans>Group members, such as billing or support, and give the group its inboxes in one place.</Trans>
                }
              />
            ) : (
              rows.map((x) => (
                <SettingLine
                  key={x.id}
                  className="relative"
                  title={
                    <Link
                      to={`/team/teams/${x.id}`}
                      className="after:absolute after:inset-0 hover:underline"
                      dir="auto"
                    >
                      {x.name}
                    </Link>
                  }
                  text={
                    [
                      x.description,
                      members
                        .filter((m) => x.member_ids.includes(m.id))
                        .map(memberName)
                        .join(", "),
                    ]
                      .filter(Boolean)
                      .join(" · ") || undefined
                  }
                  end={
                    <span className="y-s13 y-q">
                      <Plural value={x.member_ids.length} one="# member" other="# members" />
                    </span>
                  }
                />
              ))
            )}
            {canManage && (
              <div className="y-cf">
                <Button variant="outline" size="sm" onClick={() => set({ new: "1" })}>
                  <PlusIcon data-icon="inline-start" />
                  <Trans>Add team</Trans>
                </Button>
              </div>
            )}
          </SettingCard>
        )}
      </Loaded>
    </SettingsPage>
  )
}
