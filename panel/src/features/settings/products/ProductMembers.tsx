import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Switch } from "@/components/ui/switch"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type Inbox } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { memberName, useInboxMembers, useMembers, useTeams } from "@/lib/workspace"

export function ProductMembers({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws, canManage } = useSession()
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
    <SettingsPart
      title={<Trans>Who can reply</Trans>}
      text={<Trans>Owners and admins see every product; agents see the products they are given.</Trans>}
    >
      <ul className="text-sm">
        {members.map((m) => {
          const name = memberName(m)
          const entry = access.get(m.id)
          const through = list.format((entry?.team_ids ?? []).flatMap((id) => teams.get(id) ?? []))
          return (
            <li key={m.id} className="flex items-center gap-3 border-b py-3 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{name}</span>
                <span className="truncate text-muted-foreground">
                  {text.role[m.role]}
                  {m.role === "agent" && through && (
                    <>
                      {" · "}
                      <Trans>Through {through}</Trans>
                    </>
                  )}
                </span>
              </span>
              {m.role === "agent" ? (
                <Switch
                  checked={entry?.via === "direct"}
                  disabled={!canManage || toggle.isPending}
                  onCheckedChange={(on) => toggle.mutate({ memberId: m.id, on })}
                  aria-label={t`${name} can reply`}
                />
              ) : (
                <span className="text-muted-foreground">
                  <Trans>Always</Trans>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <ErrorAlert error={toggle.error} />
    </SettingsPart>
  )
}
