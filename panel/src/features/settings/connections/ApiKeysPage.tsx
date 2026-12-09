import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { KeyRoundIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { LinkButton } from "@/components/LinkButton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { API_KEY_PRESET_SCOPES, WORKSPACE_WIDE_SCOPES } from "@/features/settings/connections/apiText"
import { BotSending } from "@/features/settings/connections/BotSending"
import { createdKey, keepCreated, type CreatedKey } from "@/features/settings/connections/createdKey"
import { EditKey } from "@/features/settings/connections/KeyFields"
import { Card, SearchRows, CardRow } from "@/components/SettingsCard"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useNow } from "@/hooks/use-now"
import { api, unwrap, type ApiKey } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate, formatRelative } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes, useMemberMap } from "@/lib/workspace"

function usePresetName() {
  const { t } = useLingui()
  return (k: ApiKey) => {
    const limited = (k.inbox_ids?.length ?? 0) > 0
    const names = { read: t`Read only`, support: t`Support bot`, everything: t`Everything` }
    const match = (Object.keys(names) as (keyof typeof names)[]).find((id) => {
      const want = API_KEY_PRESET_SCOPES[id].filter((s) => !limited || !WORKSPACE_WIDE_SCOPES.includes(s))
      return want.length === k.scopes.length && want.every((s) => k.scopes.includes(s))
    })
    return match ? names[match] : t`Custom`
  }
}

function KeyState({ k }: { k: ApiKey }) {
  const { i18n } = useLingui()
  const now = useNow(60_000)
  const used = k.last_used_at && formatRelative(k.last_used_at, i18n.locale, now)
  const until = k.expires_at && formatDate(k.expires_at, i18n.locale)
  const expired = !!k.expires_at && new Date(k.expires_at).getTime() <= now
  if (k.revoked_at || expired)
    return <Badge variant="outline">{k.revoked_at ? <Trans>Revoked</Trans> : <Trans>Expired</Trans>}</Badge>
  return (
    <span className="text-end text-muted-foreground max-sm:hidden">
      {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
      {until && (
        <span className="block">
          <Trans>ends {until}</Trans>
        </span>
      )}
    </span>
  )
}

function Created({ made, onClose }: { made: CreatedKey; onClose: () => void }) {
  const name = made.name
  return (
    <Card
      tone="warn"
      icon={<KeyRoundIcon />}
      title={<Trans>The “{name}” key is ready</Trans>}
      text={<Trans>Shown only now; copy it and keep it somewhere safe.</Trans>}
      foot={
        <>
          <p>
            <Trans>Once you close this card the key is not shown again.</Trans>
          </p>
          <Button size="sm" variant="outline" onClick={onClose}>
            <Trans>Close</Trans>
          </Button>
        </>
      }
    >
      <CopyText value={made.secret} />
      <p className="text-[13px] font-medium">
        <Trans>Try it</Trans>
      </p>
      <CopyText value={`curl ${window.location.origin}/v1/inboxes \\\n  -H "Authorization: Bearer ${made.secret}"`} />
    </Card>
  )
}

export function ApiKeysPage() {
  const { t, i18n } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const preset = usePresetName()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const [confirm, dialog] = useConfirm()
  const [editing, setEditing] = useState<string | null>(null)
  const [showRevoked, setShowRevoked] = useState(false)
  const [made, setMade] = useState(createdKey)
  const list = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
    enabled: canManage,
  })
  const revoke = useChange(
    (apiKeyId: string) => unwrap(api.DELETE("/v1/api-keys/{apiKeyId}", { params: { path: { apiKeyId } } })),
    keys.apiKeys(ws)
  )
  const live = list.data?.filter((k) => !k.revoked_at).length ?? 0
  const revoked = (list.data?.length ?? 0) - live
  const ask = (k: ApiKey) => {
    const name = k.name
    confirm({
      title: <Trans>Revoke {name}?</Trans>,
      description: <Trans>Anything using this key stops working at once. This cannot be undone.</Trans>,
      confirm: <Trans>Revoke key</Trans>,
      run: () => revoke.mutate(k.id, { onSuccess: () => setEditing(null) }),
    })
  }
  return (
    <SettingsPage
      part="api-keys"
      intro={<Trans>Your servers, scripts and bots connect to the Yuva API with these keys.</Trans>}
      meta={live > 0 && <Badge variant="outline">{live}</Badge>}
      actions={
        <LinkButton to="/settings/api-keys/new">
          <PlusIcon data-icon="inline-start" />
          <Trans>New API key</Trans>
        </LinkButton>
      }
    >
      {made && (
        <Created
          made={made}
          onClose={() => {
            keepCreated(null)
            setMade(null)
          }}
        />
      )}
      <BotSending botName={list.data?.find((k) => !k.revoked_at && k.bot_name)?.bot_name ?? undefined} />
      <Loaded query={list}>
        {(rows) => {
          const shown = rows.filter((k) => showRevoked || !k.revoked_at)
          return (
            <Card
              title={<Trans>Keys</Trans>}
              text={<Trans>Each key works with the permissions and products chosen when it was made.</Trans>}
              rows={
                shown.length > 0 && (
                  <div role="list" aria-label={t`API keys`} className="border-t">
                    <SearchRows items={shown} text={(k) => `${k.name} ${k.prefix}`} label={t`Search keys`}>
                      {(found) =>
                        found.map((k) => {
                          const where = (k.inbox_ids ?? []).map(
                            (id) => inboxes.find((i) => i.id === id)?.name ?? t`Deleted inbox`
                          )
                          const maker = k.created_by ? members.get(k.created_by) : undefined
                          const count = k.scopes.length
                          const name = k.name
                          return (
                            <div key={k.id} role="listitem" className="border-t first:border-t-0">
                              <CardRow
                                title={
                                  <>
                                    {name} <code className="ms-1 text-xs text-muted-foreground">{k.prefix}…</code>
                                  </>
                                }
                                text={
                                  <>
                                    {k.bot_name ? `${k.bot_name} · ` : ""}
                                    {preset(k)} (<Plural value={count} one="# permission" other="# permissions" />) ·{" "}
                                    {where.join(", ") || t`All products`} ·{" "}
                                    {[maker?.name || maker?.email, formatDate(k.created_at, i18n.locale)]
                                      .filter(Boolean)
                                      .join(", ")}
                                  </>
                                }
                                end={
                                  <>
                                    <KeyState k={k} />
                                    {!k.revoked_at && editing !== k.id && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-label={t`Edit ${name}`}
                                        onClick={() => setEditing(k.id)}
                                      >
                                        <Trans>Edit</Trans>
                                      </Button>
                                    )}
                                  </>
                                }
                              />
                              {editing === k.id && (
                                <EditKey apiKey={k} onRevoke={() => ask(k)} onClose={() => setEditing(null)} />
                              )}
                            </div>
                          )
                        })
                      }
                    </SearchRows>
                  </div>
                )
              }
              foot={
                <>
                  <p>
                    {rows.length === 0 ? (
                      <Trans>No API keys yet.</Trans>
                    ) : (
                      <Trans>Edit changes the name, bot name and picture; revoking is there too.</Trans>
                    )}
                  </p>
                  {revoked > 0 && (
                    <Button variant="ghost" size="sm" onClick={() => setShowRevoked(!showRevoked)}>
                      {showRevoked ? (
                        <Trans>Hide revoked keys</Trans>
                      ) : (
                        <Plural value={revoked} one="Show # revoked key" other="Show # revoked keys" />
                      )}
                    </Button>
                  )}
                </>
              }
            />
          )
        }}
      </Loaded>
      {dialog}
    </SettingsPage>
  )
}
