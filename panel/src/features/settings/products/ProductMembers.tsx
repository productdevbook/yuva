import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import type { FactRow } from "@/components/FactsCard"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Card, CardBody, CardFoot, CardHeading, CardRow } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { Switch } from "@/components/ui/switch"
import { capValid, useAssignmentModes } from "@/features/settings/AssignmentFields"
import { TextField } from "@/features/settings/inputs"
import { ProductCard, type CardDraft } from "@/features/settings/products/ProductCard"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type AssignmentMode, type Inbox } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useInboxMembers, useMembers, useTeams } from "@/lib/workspace"

export function AssignmentCard({ draft }: { draft: CardDraft }) {
  const { t } = useLingui()
  const modes = useAssignmentModes()
  const { d, setD, inbox } = draft
  if (d.purpose === "mail") return null
  const name = inbox.name
  const hints: Record<AssignmentMode, React.ReactNode> = {
    off: <Trans>Rules or people assign.</Trans>,
    round_robin: <Trans>Gives it to eligible members in turn.</Trans>,
    least_open: <Trans>Gives it to the eligible member with the fewest open conversations.</Trans>,
  }
  return (
    <ProductCard
      draft={draft}
      keys={["assignMode", "assignCap"]}
      title={<Trans>Automatic assignment</Trans>}
      text={<Trans>Gives an unassigned conversation to a member when it arrives or reopens; rules run first.</Trans>}
      facts={[
        [t`Automatic assignment`, modes.find(([value]) => value === d.assignMode)?.[1]],
        ...(d.assignMode === "off"
          ? []
          : [[t`Most open conversations per member`, d.assignCap || t`No limit`] as FactRow]),
      ]}
      note={<Trans>When nobody is eligible the conversation waits and goes to the first member who is.</Trans>}
    >
      <RadioList<AssignmentMode>
        id="assignment-mode"
        label={t`Automatic assignment`}
        value={d.assignMode}
        onChange={(assignMode) => setD((x) => ({ ...x, assignMode }))}
        options={modes.map(([value, title]) => ({ value, title, hint: hints[value] }))}
      />
      {d.assignMode !== "off" && (
        <TextField
          id="assignment-cap"
          label={<Trans>Most open conversations per member</Trans>}
          hint={
            <Trans>
              Between 1 and 500, counted across the workspace; assigning by hand ignores it. Leave empty for no limit.
              Eligible: has access to {name}, has the panel or an app open, is set to Auto, under the limit, inside
              office hours.
            </Trans>
          }
          error={!capValid(d.assignCap) && <Trans>Use a whole number from 1 to 500, or leave it empty.</Trans>}
          type="number"
          inputMode="numeric"
          min={1}
          max={500}
          className="max-w-28"
          placeholder={t`No limit`}
          value={d.assignCap}
          onChange={(assignCap) => setD((x) => ({ ...x, assignCap }))}
        />
      )}
    </ProductCard>
  )
}

export function ProductMembers({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws, canManage, membership } = useSession()
  const members = useMembers().data ?? []
  const access = new Map((useInboxMembers(inbox.id).data ?? []).map((m) => [m.id, m]))
  const teams = new Map((useTeams().data ?? []).map((team) => [team.id, team.name]))
  const list = new Intl.ListFormat(i18n.locale, { type: "conjunction" })
  const toggle = useChange(
    ({ memberId, on }: { memberId: string; on: boolean }): Promise<unknown> => {
      const params = { params: { path: { inboxId: inbox.id, memberId } } }
      return on
        ? unwrap(api.PUT("/v1/inboxes/{inboxId}/members/{memberId}", params))
        : unwrap(api.DELETE("/v1/inboxes/{inboxId}/members/{memberId}", params))
    },
    keys.inboxMembers(ws, inbox.id)
  )
  return (
    <Card bare>
      <CardBody>
        <CardHeading
          title={<Trans>Who can reply</Trans>}
          text={
            <Trans>
              Owners and admins see every product; agents see the ones they are given here or through a team.
            </Trans>
          }
        />
      </CardBody>
      {members.map((m) => {
        const name = memberName(m)
        const entry = access.get(m.id)
        const through = list.format((entry?.team_ids ?? []).flatMap((id) => teams.get(id) ?? []))
        return (
          <CardRow key={m.id}>
            <PersonAvatar name={name} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">
                {name}
                {m.id === membership.member_id && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    <Trans>(you)</Trans>
                  </span>
                )}
              </span>
              <span className="truncate text-[13px] text-muted-foreground">
                {text.role[m.role]}
                {through && (
                  <>
                    {" · "}
                    <Trans>through {through}</Trans>
                  </>
                )}
              </span>
            </span>
            {m.role === "agent" && !canManage ? (
              <span className="text-[13px] text-muted-foreground">{entry ? t`Yes` : t`No`}</span>
            ) : m.role === "agent" ? (
              <Switch
                checked={entry?.via === "direct"}
                disabled={toggle.isPending}
                onCheckedChange={(on) => toggle.mutate({ memberId: m.id, on })}
                aria-label={t`${name} can reply`}
              />
            ) : (
              <span className="text-[13px] text-muted-foreground">
                <Trans>Always</Trans>
              </span>
            )}
          </CardRow>
        )
      })}
      {toggle.error ? (
        <CardBody>
          <ErrorAlert error={toggle.error} />
        </CardBody>
      ) : null}
      <CardFoot
        note={
          canManage ? (
            <Trans>The switch gives direct access and saves at once. Team access is changed on the team's page.</Trans>
          ) : (
            <Trans>Owners and admins change this setting.</Trans>
          )
        }
      />
    </Card>
  )
}
