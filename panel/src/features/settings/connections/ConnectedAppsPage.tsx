import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useNavigate } from "react-router"

import { CopyText } from "@/components/CopyText"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { API_KEY_SCOPES, useApiText } from "@/features/settings/connections/apiText"
import { ASSISTANTS, grantsFor, mcpUrl, useAssistantName } from "@/features/settings/connections/assistants"
import { useGrants, useRevokeGrant } from "@/features/settings/connections/grants"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { OAuthGrant } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useMemberMap } from "@/lib/workspace"

function GrantText({ g }: { g: OAuthGrant }) {
  const { t, i18n } = useLingui()
  const text = useApiText()
  const members = useMemberMap()
  const { canManage, membership } = useSession()
  const member = members.get(g.member_id)
  const used = g.last_used_at && formatDateTime(g.last_used_at, i18n.locale)
  const who = g.member_id === membership.member_id ? t`You` : member ? member.name || member.email : t`Deleted member`
  const scopes = API_KEY_SCOPES.every((s) => g.scopes.includes(s)) ? t`All scopes` : g.scopes.join(", ")
  return (
    <span className="whitespace-normal" title={g.scopes.map((s) => text.scope[s]).join("\n")}>
      {canManage && `${who} · `}
      {g.resource === "mcp" ? <Trans>MCP only</Trans> : <Trans>Full API</Trans>}
      {` · ${scopes} · `}
      {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
    </span>
  )
}

export function ConnectedAppsPage() {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const { membership } = useSession()
  const nameOf = useAssistantName()
  const grants = useGrants()
  const revoke = useRevokeGrant()
  return (
    <SettingsPage part="connected-apps">
      <SettingsPart
        title={<Trans>Server URL</Trans>}
        text={
          <Trans>
            Assistants work in Yuva through MCP on this server. They act as the member who connected them, with only the
            access that member approved. Drafts wait for review in Assistants.
          </Trans>
        }
      >
        <CopyText value={mcpUrl()} />
      </SettingsPart>
      <SettingsPart title={<Trans>Connections</Trans>}>
        <Loaded query={grants}>
          {(rows) =>
            rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                <Trans>Pick an assistant below to connect one.</Trans>
              </p>
            ) : (
              <SelectList
                label={t`Connections`}
                rows={rows.map((g) => {
                  const created = formatDateTime(g.created_at, i18n.locale)
                  return {
                    id: g.id,
                    name: g.client.name,
                    text: <GrantText g={g} />,
                    end: (
                      <span className="shrink-0 text-end text-muted-foreground tabular-nums">
                        <Plural value={g.requests_this_month} one="# request" other="# requests" />
                        <span className="block">
                          <Trans>Connected {created}</Trans>
                        </span>
                      </span>
                    ),
                  }
                })}
                remove={{
                  label: t`Revoke`,
                  description: <Trans>Its access ends at once. To use it again, connect it again.</Trans>,
                  run: revoke.mutateAsync,
                }}
              />
            )
          }
        </Loaded>
      </SettingsPart>
      <SettingsPart title={<Trans>Connect an assistant</Trans>}>
        <SelectList
          label={t`Assistants`}
          keys={false}
          onOpen={(id) => void navigate(`/settings/connected-apps/${id}`)}
          rows={ASSISTANTS.map((a) => {
            const Icon = a.icon
            const connected = grantsFor(a, grants.data ?? [], membership.member_id, new Set()).length > 0
            return {
              id: a.id,
              name: nameOf(a),
              icon: <Icon className="size-4 text-muted-foreground" />,
              end: connected && (
                <Badge variant="outline">
                  <Trans>Connected</Trans>
                </Badge>
              ),
            }
          })}
        />
      </SettingsPart>
    </SettingsPage>
  )
}
