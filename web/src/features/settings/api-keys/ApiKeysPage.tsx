import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BanIcon, KeyRoundIcon } from "lucide-react"
import { useState } from "react"
import { Navigate } from "react-router"

import { ErrorLine, useConfirm } from "@/components/common"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import {
  API_KEY_PRESET_SCOPES,
  formatDate,
  formatRelative,
  formatShort,
  WORKSPACE_WIDE_SCOPES,
  type ApiKeyPreset,
} from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { ApiKeyDialog } from "@/features/settings/api-keys/ApiKeyDialog"
import { ApiKeyForm, ApiKeySecret } from "@/features/settings/api-keys/ApiKeyForm"
import { useWorkspaceSettings } from "@/features/settings/connected-apps/queries"
import { DeveloperHeader } from "@/features/settings/DeveloperTabs"
import { SettingsGroup, SettingsList } from "@/components/common/SettingsGroup"
import { ToggleRow } from "@/components/common/FormParts"
import { ProductTag } from "@/components/common/ProductTag"
import { api, unwrap, type ApiKey } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSelection } from "@/hooks/use-selection"
import { meKey, useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useInboxes, useMemberMap } from "@/lib/workspace"

function BotSending() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [confirm, confirmDialog] = useConfirm()
  const workspace = useWorkspaceSettings()
  const save = useMutation({
    mutationFn: (on: boolean) => unwrap(api.PATCH("/v1/workspace", { body: { bots_may_send: on } })),
    onSuccess: (w) => {
      qc.setQueryData(keys.workspace(ws), w)
      void qc.invalidateQueries({ queryKey: meKey })
    },
  })
  const on = save.isPending ? save.variables : (workspace.data?.bots_may_send ?? false)
  return (
    <SettingsGroup>
      <ToggleRow
        title={<Trans>Bots may send</Trans>}
        hint={
          on ? (
            <Trans>API keys and assistants deliver replies at once, without a member reviewing them first.</Trans>
          ) : (
            <Trans>When off, API keys can only write drafts, and a member reviews and sends them.</Trans>
          )
        }
      >
        <Switch
          checked={on}
          disabled={save.isPending || !workspace.data}
          onCheckedChange={(v) =>
            v
              ? confirm({
                  title: <Trans>Let bots send replies?</Trans>,
                  description: (
                    <Trans>
                      API keys and assistants will deliver replies at once. Customers receive what they write, with
                      nobody reviewing it first. You can turn this off again at any time.
                    </Trans>
                  ),
                  confirm: <Trans>Turn on</Trans>,
                  run: () => save.mutate(true),
                })
              : save.mutate(false)
          }
          aria-label={t`Bots may send`}
          data-testid="bots-may-send"
        />
      </ToggleRow>
      <ErrorLine error={workspace.error ?? save.error} />
      {confirmDialog}
    </SettingsGroup>
  )
}

function usePreset() {
  const { t } = useLingui()
  return (k: ApiKey): { label: string; preset: ApiKeyPreset } => {
    const limited = (k.inbox_ids?.length ?? 0) > 0
    const mine = new Set(k.scopes)
    const presets: [Exclude<ApiKeyPreset, "custom">, string][] = [
      ["read", t`Read only`],
      ["support", t`Support bot`],
      ["everything", t`Everything`],
    ]
    for (const [id, label] of presets) {
      const want = API_KEY_PRESET_SCOPES[id].filter((s) => !limited || !WORKSPACE_WIDE_SCOPES.includes(s))
      if (want.length === mine.size && want.every((s) => mine.has(s))) return { label, preset: id }
    }
    return { label: t`Custom`, preset: "custom" }
  }
}

function KeyRow({
  k,
  check,
  onEdit,
  onRevoke,
}: {
  k: ApiKey
  check?: RowCheck
  onEdit: () => void
  onRevoke: () => void
}) {
  const [now] = useState(Date.now)
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const preset = usePreset()(k)
  const created = formatShort(k.created_at, i18n.locale)
  const creator = k.created_by ? members.get(k.created_by) : undefined
  const by = creator ? creator.name || creator.email : null
  const bot = k.bot_name || k.name
  const expires = k.expires_at ? formatDate(k.expires_at, i18n.locale) : null
  const expired = !!k.expires_at && new Date(k.expires_at).getTime() <= now
  const picked = (k.inbox_ids ?? []).map((id) => inboxes.find((i) => i.id === id))
  const inactive = !!k.revoked_at || expired
  const keyName = k.name
  const scopeList = k.scopes.join("\n")
  const count = k.scopes.length
  return (
    <ListRow
      rowId={k.id}
      testId="api-key-row"
      variant="two-line"
      check={check}
      className={inactive ? "opacity-60" : undefined}
      sender={
        <span title={bot}>
          {k.name}
          <span className="sr-only" data-testid="api-key-bot">
            {bot}
          </span>
        </span>
      }
      labels={
        <span className="flex min-w-0 flex-wrap gap-1" data-testid="api-key-inboxes">
          {picked.length === 0 ? (
            <span className="text-caption text-muted-foreground">
              <Trans>All products</Trans>
            </span>
          ) : (
            picked.map((i, n) => (
              <ProductTag key={i?.id ?? n} name={i?.name ?? t`Deleted inbox`} color={i?.branding.color} />
            ))
          )}
        </span>
      }
      meta={
        k.revoked_at ? (
          <Trans>Revoked</Trans>
        ) : k.last_used_at ? (
          formatRelative(k.last_used_at, i18n.locale, now)
        ) : (
          <Trans>never</Trans>
        )
      }
      date={
        <span title={by ?? undefined}>
          {created}
          {expires && (
            <span className={cn("ms-1.5", expired && "text-bad")} data-testid="api-key-expiry">
              {expired ? <Trans>expired {expires}</Trans> : <Trans>until {expires}</Trans>}
            </span>
          )}
        </span>
      }
      title={<code className="font-mono text-caption text-faint">{k.prefix}…</code>}
      secondary={
        <span title={scopeList} data-testid="api-key-scopes">
          {preset.label} · <Plural value={count} one="# scope" other="# scopes" />
        </span>
      }
      action={
        !k.revoked_at && (
          <>
            <Button
              variant="plain"
              size="bar"
              onClick={onEdit}
              aria-label={t`Edit ${keyName}`}
              data-testid="api-key-edit"
            >
              <Trans>Edit</Trans>
            </Button>
            <Button
              variant="plain-bad"
              size="bar"
              onClick={onRevoke}
              aria-label={t`Revoke ${keyName}`}
              data-testid="api-key-revoke"
            >
              <Trans>Revoke</Trans>
            </Button>
          </>
        )
      }
    />
  )
}

export function ApiKeysPage() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const [editing, setEditing] = useState<ApiKey | null>(null)
  const [adding, setAdding] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const [showRevoked, setShowRevoked] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const list = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
    enabled: canManage,
  })
  const revoke = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/api-keys/{apiKeyId}", { params: { path: { apiKeyId: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.apiKeys(ws) }),
  })
  const all = list.data ?? []
  const selectable = all.filter((k) => !k.revoked_at)
  const selection = useSelection(selectable.map((k) => k.id))
  if (!canManage) return <Navigate to="/settings/profile" replace />
  const revoked = all.filter((k) => k.revoked_at)
  const shown = showRevoked ? all : all.filter((k) => !k.revoked_at)
  const nRevoked = revoked.length
  return (
    <>
      <DeveloperHeader
        current="api-keys"
        onCreate={() => {
          setSecret(null)
          setAdding(true)
        }}
        creating={adding}
      />
      {adding && (
        <ApiKeyForm
          onClose={() => setAdding(false)}
          onCreated={(s) => {
            setAdding(false)
            setSecret(s)
          }}
        />
      )}
      {secret && <ApiKeySecret secret={secret} onDone={() => setSecret(null)} />}
      <BotSending />
      {list.isPending ? (
        <SettingsList>
          <ListSkeleton rows={3} />
        </SettingsList>
      ) : all.length === 0 ? (
        <EmptyView
          icon={<KeyRoundIcon aria-hidden className="size-6 text-faint" />}
          title={<Trans>No API keys yet</Trans>}
          text={
            <Trans>
              A key lets your backend, a script or a bot read and write conversations. Limit it to the products and
              scopes it needs.
            </Trans>
          }
          testId="api-keys-empty"
        />
      ) : (
        <section aria-label={t`API keys`} className="flex flex-col">
          <SelectAllRow selection={selection} total={selectable.length} />
          <SettingsList>
            {shown.map((k) => (
              <KeyRow
                key={k.id}
                k={k}
                check={
                  k.revoked_at
                    ? undefined
                    : {
                        checked: selection.has(k.id),
                        selecting: selection.selecting,
                        name: k.name,
                        onToggle: (range) => selection.toggle(k.id, range),
                      }
                }
                onEdit={() => setEditing(k)}
                onRevoke={() => {
                  const keyName = k.name
                  confirm({
                    title: <Trans>Revoke {keyName}?</Trans>,
                    description: <Trans>Anything using this key stops working at once.</Trans>,
                    confirm: <Trans>Revoke</Trans>,
                    run: () => revoke.mutate(k.id),
                  })
                }}
              />
            ))}
          </SettingsList>
          <div className="flex items-center gap-3 py-2.5 text-caption text-faint">
            {nRevoked > 0 && (
              <button
                type="button"
                className="whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
                onClick={() => setShowRevoked(!showRevoked)}
                data-testid="api-keys-revoked"
              >
                {showRevoked ? <Trans>Hide revoked</Trans> : <Trans>Show {nRevoked} revoked</Trans>}
              </button>
            )}
            <span className="ms-auto">
              <Trans>The secret is shown once, when a key is made.</Trans>
            </span>
          </div>
        </section>
      )}
      <ErrorLine error={list.error ?? revoke.error} />
      <EachBulkBar
        selection={selection}
        name={(id) => all.find((k) => k.id === id)?.name ?? id}
        placement="sticky"
        actions={[
          {
            key: "revoke",
            label: <Trans>Revoke</Trans>,
            title: t`Revoke the selected API keys`,
            icon: <BanIcon aria-hidden />,
            bad: true,
            confirm: {
              title: <Trans>Revoke the selected API keys?</Trans>,
              description: <Trans>Anything using these keys stops working at once.</Trans>,
              confirm: <Trans>Revoke</Trans>,
            },
            run: (id) => unwrap(api.DELETE("/v1/api-keys/{apiKeyId}", { params: { path: { apiKeyId: id } } })),
            after: () => void qc.invalidateQueries({ queryKey: keys.apiKeys(ws) }),
          },
        ]}
      />
      {editing && <ApiKeyDialog apiKey={editing} onClose={() => setEditing(null)} />}
      {confirmDialog}
    </>
  )
}
