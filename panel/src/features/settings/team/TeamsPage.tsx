import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { ApiError, api, unwrap } from "@/lib/api"
import { ListEmpty } from "@/components/List"
import { SettingCard } from "@/components/SettingRow"
import { CardRow, SearchRows } from "@/components/SettingsCard"
import { Lead, Optional } from "@/components/SettingsBlocks"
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
import { memberName, useInboxes, useMembers, useTeams } from "@/lib/workspace"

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

function Coverage() {
  const teams = useTeams().data ?? []
  const inboxes = useInboxes().data ?? []
  const agents = (useMembers().data ?? []).filter((m) => m.role === "agent")
  const bareInboxes = inboxes.filter((i) => !teams.some((x) => x.inbox_ids.includes(i.id))).length
  const bareAgents = agents.filter((m) => !teams.some((x) => x.member_ids.includes(m.id))).length
  if (teams.length === 0 || (bareInboxes === 0 && bareAgents === 0)) return null
  return (
    <Lead>
      {bareInboxes === 0 ? (
        <Trans>Every inbox is open to at least one team</Trans>
      ) : (
        <span className="text-warn">
          <Plural value={bareInboxes} one="# inbox is in no team" other="# inboxes are in no team" />
        </span>
      )}
      {", "}
      {bareAgents === 0 ? (
        <Trans>every agent is in at least one team.</Trans>
      ) : (
        <span className="text-warn">
          <Plural
            value={bareAgents}
            one="# agent is in no team and sees no inbox."
            other="# agents are in no team and see no inbox."
          />
        </span>
      )}
    </Lead>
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
      title={t`Team`}
      wide
      intro={<Trans>The people who work in {name} and their teams.</Trans>}
      nav={<TeamTabs current="teams" />}
      actions={canManage && <InviteButton />}
    >
      <Coverage />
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
              <SearchRows items={rows} text={(x) => `${x.name} ${x.description}`} label={t`Search teams`}>
                {(shown) =>
                  shown.map((x) => (
                    <CardRow
                      key={x.id}
                      to={`/team/teams/${x.id}`}
                      title={<span className="font-medium">{x.name}</span>}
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
                        <span className="text-[13px] text-ink-quiet tabular-nums">
                          <Plural value={x.member_ids.length} one="# member" other="# members" />
                        </span>
                      }
                    />
                  ))
                }
              </SearchRows>
            )}
            {canManage && (
              <div className="flex min-h-12 items-center px-4">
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
