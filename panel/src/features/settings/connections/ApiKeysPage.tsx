import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { SelectList } from "@/components/SelectList"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EditKeyDialog, NewKeyDialog } from "@/features/settings/connections/ApiKeyDialogs"
import { API_KEY_PRESET_SCOPES, WORKSPACE_WIDE_SCOPES } from "@/features/settings/connections/apiText"
import { BotSending } from "@/features/settings/connections/BotSending"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SecretDialog } from "@/features/settings/SecretDialog"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import { useNow } from "@/hooks/use-now"
import { api, unwrap, type ApiKey } from "@/lib/api"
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
    <span className="shrink-0 text-end text-muted-foreground">
      {used ? <Trans>last used {used}</Trans> : <Trans>never used</Trans>}
      {until && (
        <span className="block">
          <Trans>until {until}</Trans>
        </span>
      )}
    </span>
  )
}

export function ApiKeysPage() {
  const { t, i18n } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const { params, set } = useAddress()
  const preset = usePresetName()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const [editing, setEditing] = useState<ApiKey | null>(null)
  const [secret, setSecret] = useState("")
  const [showRevoked, setShowRevoked] = useState(false)
  const list = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
    enabled: canManage,
  })
  const revoke = useChange(
    (apiKeyId: string) => unwrap(api.DELETE("/v1/api-keys/{apiKeyId}", { params: { path: { apiKeyId } } })),
    keys.apiKeys(ws)
  )
  const removal: Removal = {
    label: t`Revoke`,
    description: <Trans>Anything using these keys stops working at once.</Trans>,
    run: revoke.mutateAsync,
  }
  const revoked = list.data?.filter((k) => k.revoked_at).length ?? 0
  const add = (
    <Button onClick={() => set({ new: "1" })}>
      <Trans>New API key</Trans>
    </Button>
  )
  return (
    <SettingsPage part="api-keys" list actions={!!list.data?.length && add}>
      {canManage && <BotSending />}
      <Loaded query={list} empty={<Trans>No API keys yet</Trans>} action={add}>
        {(rows) => (
          <SelectList
            label={t`API keys`}
            onOpen={(id) => setEditing(rows.find((k) => k.id === id && !k.revoked_at) ?? null)}
            rows={rows
              .filter((k) => showRevoked || !k.revoked_at)
              .map((k) => {
                const where = (k.inbox_ids ?? []).map(
                  (id) => inboxes.find((i) => i.id === id)?.name ?? t`Deleted inbox`
                )
                const maker = k.created_by ? members.get(k.created_by) : undefined
                const count = k.scopes.length
                return {
                  id: k.id,
                  name: k.name,
                  fixed: !!k.revoked_at,
                  text: (
                    <>
                      <code>{k.prefix}…</code> · {preset(k)} (<Plural value={count} one="# scope" other="# scopes" />) ·{" "}
                      {where.join(", ") || t`All products`} ·{" "}
                      {[maker?.name || maker?.email, formatDate(k.created_at, i18n.locale)].filter(Boolean).join(", ")}
                    </>
                  ),
                  end: <KeyState k={k} />,
                }
              })}
            remove={removal}
          />
        )}
      </Loaded>
      {revoked > 0 && (
        <Button variant="ghost" className="self-start" onClick={() => setShowRevoked(!showRevoked)}>
          {showRevoked ? <Trans>Hide revoked</Trans> : <Trans>Show {revoked} revoked</Trans>}
        </Button>
      )}
      {canManage && params.has("new") && (
        <NewKeyDialog
          onClose={() => set({ new: "" })}
          onCreated={(s) => {
            set({ new: "" })
            setSecret(s)
          }}
        />
      )}
      {editing && <EditKeyDialog apiKey={editing} remove={removal} onClose={() => setEditing(null)} />}
      {secret && (
        <SecretDialog
          title={<Trans>The key is ready</Trans>}
          description={<Trans>Shown only now. Copy it and store it safely.</Trans>}
          secret={secret}
          example={`curl -H "Authorization: Bearer ${secret}" ${window.location.origin}/v1/inboxes`}
          onClose={() => setSecret("")}
        />
      )}
    </SettingsPage>
  )
}
