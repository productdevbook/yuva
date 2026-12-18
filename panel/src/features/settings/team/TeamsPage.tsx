import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ApiError, api, unwrap } from "@/lib/api"
import { Card, SearchRows, CardRow, SaveCard } from "@/components/SettingsCard"
import { Lead, Optional } from "@/components/SettingsBlocks"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useMembers, useTeams } from "@/lib/workspace"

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
    <SaveCard
      title={<Trans>New team</Trans>}
      text={<Trans>You set its members, inboxes and automatic assignment on the team’s page.</Trans>}
      note={<Trans>Name up to 64 characters, description up to 500.</Trans>}
      submit={<Trans>Create team</Trans>}
      changed={!!name.trim()}
      ready={!taken}
      saving={create.isPending}
      error={conflict ? undefined : create.error}
      onCancel={onClose}
      onSave={() => create.mutate(undefined, { onSuccess: (team) => void navigate(`/team/teams/${team.id}`) })}
    >
      <TextField
        id="team-name"
        label={<Trans>Name</Trans>}
        autoFocus
        maxLength={64}
        placeholder={t`Billing`}
        className="max-w-[400px]"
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
    </SaveCard>
  )
}

function Coverage() {
  const teams = useTeams().data ?? []
  const inboxes = useInboxes().data ?? []
  const agents = (useMembers().data ?? []).filter((m) => m.role === "agent")
  const bareInboxes = inboxes.filter((i) => !teams.some((x) => x.inbox_ids.includes(i.id))).length
  const bareAgents = agents.filter((m) => !teams.some((x) => x.member_ids.includes(m.id))).length
  if (teams.length === 0) return null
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
  const { canManage } = useSession()
  const teams = useTeams()
  const { params, set } = useAddress()
  const adding = canManage && params.has("new")
  const count = teams.data?.length ?? 0
  return (
    <SettingsPage
      part="teams"
      intro={
        <Trans>Group members such as billing or support; every member of a team sees the inboxes given to it.</Trans>
      }
      meta={count > 0 && <Badge variant="outline">{count}</Badge>}
      actions={
        canManage && (
          <Button onClick={() => set({ new: "1" })}>
            <PlusIcon data-icon="inline-start" />
            <Trans>New team</Trans>
          </Button>
        )
      }
    >
      <Coverage />
      {adding && <NewTeam onClose={() => set({ new: "" })} />}
      <Loaded
        query={teams}
        empty={
          !adding && (
            <Trans>Group members, such as billing or support, and give the group its inboxes in one place.</Trans>
          )
        }
      >
        {(rows) =>
          rows.length > 0 && (
            <Card
              rows={
                <div role="list" aria-label={t`Teams`}>
                  <SearchRows items={rows} text={(x) => `${x.name} ${x.description}`} label={t`Search teams`}>
                    {(shown) =>
                      shown.map((x) => (
                        <CardRow
                          key={x.id}
                          to={`/team/teams/${x.id}`}
                          title={x.name}
                          text={x.description || undefined}
                          end={
                            <span className="text-muted-foreground tabular-nums max-sm:hidden">
                              <Plural value={x.member_ids.length} one="# member" other="# members" />
                              {" · "}
                              <Plural value={x.inbox_ids.length} one="# inbox" other="# inboxes" />
                            </span>
                          }
                        />
                      ))
                    }
                  </SearchRows>
                </div>
              }
            />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
