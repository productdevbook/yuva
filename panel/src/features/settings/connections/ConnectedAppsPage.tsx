import { Plural, Trans, useLingui } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"
import { GrantProducts } from "@/components/GrantProducts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { API_KEY_SCOPES, useApiText } from "@/features/settings/connections/apiText"
import { ASSISTANTS, grantsFor, mcpUrl, useAssistantName } from "@/features/settings/connections/assistants"
import { useGrants, useRevokeGrant } from "@/features/settings/connections/grants"
import { Card, SearchRows, CardRow } from "@/components/SettingsCard"
import { Dot, Lead } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { OAuthGrant } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useInboxes, useMemberMap } from "@/lib/workspace"

function useHints() {
  const { t } = useLingui()
  return {
    claude: t`As a custom connector in claude.ai and Claude Desktop`,
    "claude-code": t`Two commands in a terminal`,
    codex: t`Command line and IDE extension, two commands`,
    chatgpt: t`As a custom MCP server in ChatGPT on the web`,
    cursor: t`One click or an mcp.json file`,
    vscode: t`One click, a command or .vscode/mcp.json`,
    other: t`Any client that connects over Streamable HTTP`,
  }
}

function Icon({ g }: { g: OAuthGrant }) {
  const a = ASSISTANTS.find((x) => x.matches(g)) ?? ASSISTANTS[ASSISTANTS.length - 1]
  const I = a.icon
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
      <I className="size-3.5" />
    </span>
  )
}

function GrantRow({ g, onRevoke }: { g: OAuthGrant; onRevoke: () => void }) {
  const { t, i18n } = useLingui()
  const text = useApiText()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const { canManage, membership } = useSession()
  const member = members.get(g.member_id)
  const used = g.last_used_at && formatRelative(g.last_used_at, i18n.locale)
  const who = g.member_id === membership.member_id ? t`You` : member ? member.name || member.email : t`Deleted member`
  const all = API_KEY_SCOPES.every((s) => g.scopes.includes(s))
  const name = g.client.name
  return (
    <CardRow
      icon={<Icon g={g} />}
      title={name}
      text={
        <>
          {g.device_name && g.device_name !== name && `${g.device_name} · `}
          {canManage && `${who} · `}
          {g.resource === "mcp" ? <Trans>MCP only</Trans> : <Trans>Full API</Trans>}
          {" · "}
          {g.drafts_only && (
            <>
              <Trans>Drafts only: a member reviews and sends</Trans>
              {" · "}
            </>
          )}
          {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
          {" · "}
          <Plural value={g.requests_this_month} one="# request this month" other="# requests this month" />
          <GrantProducts ids={g.inbox_ids} inboxes={inboxes} />
          <span className="block text-foreground" title={g.scopes.map((s) => text.scope[s]).join("\n")}>
            {all ? (
              <Trans>Every permission the member’s role allows.</Trans>
            ) : (
              g.scopes.map((s) => text.scope[s]).join(", ")
            )}
          </span>
        </>
      }
      end={
        <Button variant="ghost" size="sm" aria-label={t`Revoke ${name}`} onClick={onRevoke}>
          <Trans>Revoke</Trans>
        </Button>
      }
    />
  )
}

export function ConnectedAppsPage() {
  const { t } = useLingui()
  const { membership } = useSession()
  const nameOf = useAssistantName()
  const hints = useHints()
  const grants = useGrants()
  const revoke = useRevokeGrant()
  const [confirm, dialog] = useConfirm()
  const assistants = (grants.data ?? []).filter((g) => !g.device_name)
  const total = grants.data?.length ?? 0
  const count = assistants.length
  const requests = assistants.reduce((n, g) => n + g.requests_this_month, 0)
  return (
    <SettingsPage
      part="connected-apps"
      intro={
        <Trans>
          Assistants work in Yuva as the member who connected them, with only the access that member approved.
        </Trans>
      }
      meta={total > 0 && <Badge variant="outline">{total}</Badge>}
    >
      {count > 0 && (
        <Lead>
          <Plural value={count} one="# assistant is connected" other="# assistants are connected" />
          {"; "}
          <Plural
            value={requests}
            one="together they made # request this month."
            other="together they made # requests this month."
          />
        </Lead>
      )}
      <Card
        title={<Trans>Server address</Trans>}
        text={<Trans>Give your assistant this address; it connects to Yuva’s MCP server here.</Trans>}
        foot={
          <p>
            <Trans>Drafts the assistants write wait for review in the conversation.</Trans>
          </p>
        }
      >
        <CopyText value={mcpUrl()} />
      </Card>
      <Loaded query={grants}>
        {(rows) =>
          rows.length > 0 && (
            <Card
              title={<Trans>Connections</Trans>}
              text={<Trans>Owners and admins see and revoke everyone’s connections; members see only their own.</Trans>}
              rows={
                <div role="list" aria-label={t`Connections`} className="border-t">
                  <SearchRows
                    items={rows}
                    text={(g) => `${g.client.name} ${g.device_name ?? ""}`}
                    label={t`Search connections`}
                  >
                    {(shown) =>
                      shown.map((g) => {
                        const name = g.client.name
                        return (
                          <GrantRow
                            key={g.id}
                            g={g}
                            onRevoke={() =>
                              confirm({
                                title: <Trans>Revoke {name}?</Trans>,
                                description: <Trans>Its access ends at once. To use it again, connect it again.</Trans>,
                                confirm: <Trans>Revoke</Trans>,
                                run: () => revoke.mutate(g.id),
                              })
                            }
                          />
                        )
                      })
                    }
                  </SearchRows>
                </div>
              }
              foot={
                <p>
                  <Trans>Revoking ends access at once; to use it again, connect it again.</Trans>
                </p>
              }
            />
          )
        }
      </Loaded>
      <Card
        title={<Trans>Connect an assistant</Trans>}
        text={<Trans>Pick one; we show the steps and the suggested permissions.</Trans>}
        rows={
          <div role="list" aria-label={t`Assistants`} className="border-t">
            {ASSISTANTS.map((a) => {
              const I = a.icon
              const connected = grantsFor(a, grants.data ?? [], membership.member_id, new Set()).length > 0
              return (
                <CardRow
                  key={a.id}
                  to={`/settings/connected-apps/${a.id}`}
                  icon={
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                      <I className="size-3.5" />
                    </span>
                  }
                  title={nameOf(a)}
                  text={hints[a.id]}
                  end={
                    connected && (
                      <Dot tone="good">
                        <Trans>Connected</Trans>
                      </Dot>
                    )
                  }
                />
              )
            })}
          </div>
        }
      />
      {dialog}
    </SettingsPage>
  )
}
