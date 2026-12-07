import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useNavigate } from "react-router"

import { EditArea, EditDialog, EditText } from "@/components/EditDialog"
import type { Removal } from "@/components/RemoveButton"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useTeams } from "@/lib/workspace"

const NAME_MAX = 64
const DESCRIPTION_MAX = 500

function NewTeamDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const save = useChange(
    (body: { name: string; description: string }) => unwrap(api.POST("/v1/teams", { body })),
    keys.teams(ws)
  )
  const value = name.trim()
  const problem = !value
    ? t`Enter a name for the team.`
    : value.length > NAME_MAX
      ? t`Shorten the name to 64 characters or fewer.`
      : undefined
  return (
    <EditDialog
      title={<Trans>New team</Trans>}
      description={<Trans>Members, inboxes and assignment are set on the team's page.</Trans>}
      invalid={!!problem || description.length > DESCRIPTION_MAX}
      errorField="name"
      onSave={() =>
        save.mutateAsync({ name: value, description: description.trim() }).then((made) => {
          void navigate(`/team/teams/${made.id}`)
        })
      }
      onClose={onClose}
    >
      <EditText
        id="name"
        label={<Trans>Name</Trans>}
        placeholder={t`Billing`}
        problem={problem}
        autoFocus
        value={name}
        onChange={setName}
      />
      <EditArea
        id="description"
        label={<Trans>Description</Trans>}
        optional
        problem={
          description.length > DESCRIPTION_MAX ? t`Shorten the description to 500 characters or fewer.` : undefined
        }
        value={description}
        onChange={setDescription}
      />
    </EditDialog>
  )
}

export function TeamsPage() {
  const { t } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const teams = useTeams()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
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
    <Button onClick={() => setCreating(true)}>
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
            onOpen={(id) => void navigate(`/team/teams/${id}`)}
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
      {creating && <NewTeamDialog onClose={() => setCreating(false)} />}
    </SettingsPage>
  )
}
