import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { AssignmentFields, capValid } from "@/components/common/AssignmentFields"
import { ErrorLine } from "@/components/common"
import { FormPage } from "@/components/common/FormPage"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { useEnumText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api, unwrap, type AssignmentMode, type Team } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useMembers, useTeams } from "@/lib/workspace"

const MAX_MEMBERS = 500
const MAX_INBOXES = 100

function Details({
  team,
  onSaved,
  onClose,
}: {
  team: Team | null
  onSaved: (id: string) => void
  onClose: () => void
}) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [name, setName] = useState(team?.name ?? "")
  const [description, setDescription] = useState(team?.description ?? "")
  const [mode, setMode] = useState<AssignmentMode>(team?.assignment_mode ?? "off")
  const [cap, setCap] = useState(team?.assignment_cap ? String(team.assignment_cap) : "")
  const capNumber = cap === "" ? null : Number(cap)
  const save = useMutation({
    mutationFn: () =>
      team
        ? unwrap(
            api.PATCH("/v1/teams/{teamId}", {
              params: { path: { teamId: team.id } },
              body: { name, description, assignment_mode: mode, assignment_cap: capNumber },
            })
          )
        : unwrap(
            api.POST("/v1/teams", {
              body: {
                name,
                description,
                assignment_mode: mode,
                ...(capNumber === null ? {} : { assignment_cap: capNumber }),
              },
            })
          ),
    onSuccess: (saved) => {
      if (!team) qc.setQueryData<Team[]>(keys.teams(ws), (old) => (old ? [...old, saved] : old))
      void qc.invalidateQueries({ queryKey: keys.teams(ws) })
      if (team) onClose()
      else onSaved(saved.id)
    },
  })
  const changed =
    !team ||
    name !== team.name ||
    description !== team.description ||
    mode !== team.assignment_mode ||
    capNumber !== (team.assignment_cap ?? null)
  return (
    <FormPage
      title={team ? <Trans>Edit team</Trans> : <Trans>New team</Trans>}
      submit={team ? <Trans>Save</Trans> : <Trans>Create team</Trans>}
      onSubmit={() => save.mutate()}
      busy={save.isPending}
      ready={name.trim() !== "" && changed && capValid(cap)}
      error={save.error}
      className="max-w-none"
      footer={
        <>
          <Button
            variant="ink"
            type="submit"
            size="bar"
            disabled={save.isPending || name.trim() === "" || !changed || !capValid(cap)}
            data-testid="team-save"
          >
            {team ? <Trans>Save</Trans> : <Trans>Create team</Trans>}
          </Button>
          <Button type="button" size="bar" variant="line" onClick={onClose}>
            {team ? <Trans>Close</Trans> : <Trans>Cancel</Trans>}
          </Button>
        </>
      }
    >
      <Field>
        <FieldLabel htmlFor="team-name">
          <Trans>Name</Trans>
        </FieldLabel>
        <Input
          id="team-name"
          required
          autoFocus={!team}
          maxLength={64}
          value={name}
          placeholder={t`Billing`}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="team-description">
          <Trans>Description</Trans>
        </FieldLabel>
        <Input
          id="team-description"
          maxLength={500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <AssignmentFields scope="team" mode={mode} cap={cap} onMode={setMode} onCap={setCap} />
    </FormPage>
  )
}

function Picks({
  title,
  count,
  limit,
  children,
}: {
  title: React.ReactNode
  count: number
  limit: number
  children: React.ReactNode
}) {
  return (
    <SettingsGroup
      title={title}
      action={
        <span className="text-caption text-muted-foreground tabular-nums">
          {count}/{limit}
        </span>
      }
      flush
      className="max-h-72 overflow-y-auto"
    >
      {children}
    </SettingsGroup>
  )
}

function Pick({
  checked,
  disabled,
  onChange,
  label,
  detail,
  testId,
}: {
  checked: boolean
  disabled: boolean
  onChange: (on: boolean) => void
  label: string
  detail?: string
  testId: string
}) {
  return (
    <SettingsRow label title={label} description={detail} className="min-h-10 py-2">
      <Checkbox checked={checked} disabled={disabled} onCheckedChange={onChange} data-testid={testId} />
    </SettingsRow>
  )
}

function Access({ team }: { team: Team }) {
  const text = useEnumText()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const members = useMembers().data ?? []
  const inboxes = useInboxes().data ?? []
  const toggle = useMutation({
    mutationFn: ({ kind, id, on }: { kind: "members" | "inboxes"; id: string; on: boolean }) => {
      if (kind === "members") {
        const params = { params: { path: { teamId: team.id, memberId: id } } }
        return on
          ? unwrap(api.PUT("/v1/teams/{teamId}/members/{memberId}", params))
          : unwrap(api.DELETE("/v1/teams/{teamId}/members/{memberId}", params))
      }
      const params = { params: { path: { teamId: team.id, inboxId: id } } }
      return on
        ? unwrap(api.PUT("/v1/teams/{teamId}/inboxes/{inboxId}", params))
        : unwrap(api.DELETE("/v1/teams/{teamId}/inboxes/{inboxId}", params))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.teams(ws) }),
  })
  return (
    <div className="flex flex-col gap-6">
      <Picks title={<Trans>Members</Trans>} count={team.member_ids.length} limit={MAX_MEMBERS}>
        {members.map((m) => (
          <Pick
            key={m.id}
            checked={team.member_ids.includes(m.id)}
            disabled={toggle.isPending}
            onChange={(on) => toggle.mutate({ kind: "members", id: m.id, on })}
            label={m.name || m.email}
            detail={text.role[m.role]}
            testId="team-member"
          />
        ))}
      </Picks>
      <Picks title={<Trans>Inbox access</Trans>} count={team.inbox_ids.length} limit={MAX_INBOXES}>
        {inboxes.map((i) => (
          <Pick
            key={i.id}
            checked={team.inbox_ids.includes(i.id)}
            disabled={toggle.isPending}
            onChange={(on) => toggle.mutate({ kind: "inboxes", id: i.id, on })}
            label={i.name}
            testId="team-inbox"
          />
        ))}
      </Picks>
      <ErrorLine error={toggle.error} />
    </div>
  )
}

export function TeamEditor({
  teamId,
  onSaved,
  onClose,
}: {
  teamId: string | null
  onSaved: (id: string) => void
  onClose: () => void
}) {
  const team = useTeams().data?.find((x) => x.id === teamId) ?? null
  return (
    <div className="flex flex-col gap-8" data-testid="team-editor">
      {(teamId === null || team) && <Details key={team?.id ?? "new"} team={team} onSaved={onSaved} onClose={onClose} />}
      {team && <Access team={team} />}
    </div>
  )
}
