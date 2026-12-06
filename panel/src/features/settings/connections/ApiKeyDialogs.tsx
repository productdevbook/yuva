import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { RadioCards } from "@/components/RadioCards"
import { LinkForm } from "@/features/linking/LinkForm"
import {
  API_KEY_PRESET_SCOPES,
  API_KEY_SCOPES,
  OWNER_ONLY_SCOPES,
  useApiText,
  WORKSPACE_WIDE_SCOPES,
  type ApiKeyPreset,
} from "@/features/settings/connections/apiText"
import { idempotencyKey } from "@/features/settings/idempotency"
import { ManyField, TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type ApiKey, type ApiKeyCreate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { newId } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

type Bot = { name: string; botName: string; avatar: string }

function BotFields({ bot, onChange }: { bot: Bot; onChange: (bot: Bot) => void }) {
  const { t } = useLingui()
  return (
    <>
      <TextField
        id="key-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Name it after the backend, script or bot that will use it.</Trans>}
        autoFocus
        maxLength={200}
        placeholder={t`Production backend`}
        value={bot.name}
        onChange={(name) => onChange({ ...bot, name })}
      />
      <TextField
        id="key-bot-name"
        label={<Trans>Bot name (optional)</Trans>}
        hint={<Trans>Shown on its messages. The key's name when empty.</Trans>}
        maxLength={200}
        placeholder={bot.name.trim() || t`Billing bot`}
        value={bot.botName}
        onChange={(botName) => onChange({ ...bot, botName })}
      />
      <TextField
        id="key-bot-avatar"
        label={<Trans>Bot avatar (optional)</Trans>}
        hint={<Trans>An https image URL.</Trans>}
        type="url"
        pattern="https://.*"
        maxLength={2000}
        placeholder="https://"
        value={bot.avatar}
        onChange={(avatar) => onChange({ ...bot, avatar })}
      />
    </>
  )
}

export function EditKeyDialog({ apiKey, remove, onClose }: { apiKey: ApiKey; remove?: Removal; onClose: () => void }) {
  const { workspaceId: ws } = useSession()
  const [bot, setBot] = useState<Bot>({
    name: apiKey.name,
    botName: apiKey.bot_name ?? "",
    avatar: apiKey.bot_avatar_url ?? "",
  })
  const save = useChange(
    () =>
      unwrap(
        api.PATCH("/v1/api-keys/{apiKeyId}", {
          params: { path: { apiKeyId: apiKey.id } },
          body: {
            name: bot.name.trim(),
            bot_name: bot.botName.trim() || null,
            bot_avatar_url: bot.avatar.trim() || null,
          },
        })
      ),
    keys.apiKeys(ws)
  )
  return (
    <LinkForm
      title={<Trans>Edit API key</Trans>}
      description={<Trans>Scopes, inboxes and expiry stay as they are. For different ones, create a new key.</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!bot.name.trim()}
      error={save.error}
      onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
      remove={remove && { ...remove, id: apiKey.id }}
      onClose={onClose}
    >
      <BotFields bot={bot} onChange={setBot} />
    </LinkForm>
  )
}

export function NewKeyDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (secret: string) => void }) {
  const { t } = useLingui()
  const text = useApiText()
  const { workspaceId: ws, isOwner } = useSession()
  const inboxes = useInboxes().data ?? []
  const [bot, setBot] = useState<Bot>({ name: "", botName: "", avatar: "" })
  const [inboxIds, setInboxIds] = useState<string[]>([])
  const [preset, setPreset] = useState<ApiKeyPreset>("support")
  const [custom, setCustom] = useState(API_KEY_PRESET_SCOPES.everything)
  const [expiry, setExpiry] = useState("")
  const [key] = useState(newId)
  const [today] = useState(() => new Date().toLocaleDateString("sv"))
  const limited = inboxIds.length > 0
  const allowed = API_KEY_SCOPES.filter(
    (s) => (!limited || !WORKSPACE_WIDE_SCOPES.includes(s)) && (isOwner || !OWNER_ONLY_SCOPES.includes(s))
  )
  const wanted = preset === "custom" ? custom : API_KEY_PRESET_SCOPES[preset]
  const scopes = allowed.filter((s) => wanted.includes(s))
  const create = useChange(() => {
    const body: ApiKeyCreate = { name: bot.name.trim(), scopes }
    if (limited) body.inbox_ids = inboxIds
    if (expiry) body.expires_at = new Date(`${expiry}T23:59:59`).toISOString()
    if (bot.botName.trim()) body.bot_name = bot.botName.trim()
    if (bot.avatar.trim()) body.bot_avatar_url = bot.avatar.trim()
    return unwrap(
      api.POST("/v1/api-keys", {
        body,
        params: { header: { "Idempotency-Key": idempotencyKey(key, "api-key", body) } },
      })
    )
  }, keys.apiKeys(ws))
  return (
    <LinkForm
      title={<Trans>New API key</Trans>}
      description={<Trans>Scopes and inboxes cannot be changed later. For different ones, create a new key.</Trans>}
      submit={<Trans>Create key</Trans>}
      busy={create.isPending}
      ready={!!bot.name.trim() && scopes.length > 0}
      error={create.error}
      onSubmit={() => create.mutate(undefined, { onSuccess: (r) => onCreated(r.secret) })}
      onClose={onClose}
    >
      <BotFields bot={bot} onChange={setBot} />
      {inboxes.length > 0 && (
        <ManyField
          id="key-inboxes"
          label={<Trans>Inboxes</Trans>}
          hint={
            limited ? (
              <Trans>
                The key sees only these inboxes and cannot manage inboxes, webhooks or the workspace, or read the audit
                log.
              </Trans>
            ) : (
              <Trans>None picked: the key sees every inbox.</Trans>
            )
          }
          value={inboxIds}
          options={inboxes.map((i) => [i.id, i.name])}
          onChange={setInboxIds}
        />
      )}
      <RadioCards<ApiKeyPreset>
        id="key-preset"
        label={t`Access`}
        value={preset}
        onChange={setPreset}
        options={[
          {
            value: "read",
            title: <Trans>Read only</Trans>,
            hint: (
              <Trans>Look at conversations, contacts, inboxes, lists, broadcasts and analytics. Change nothing.</Trans>
            ),
          },
          {
            value: "support",
            title: <Trans>Support bot</Trans>,
            hint: <Trans>Answer and organise conversations, write notes, keep contacts and labels up to date.</Trans>,
          },
          {
            value: "everything",
            title: <Trans>Everything</Trans>,
            hint: <Trans>Every scope except sending broadcasts and reading the audit log.</Trans>,
          },
          { value: "custom", title: <Trans>Custom</Trans>, hint: <Trans>Pick each scope yourself.</Trans> },
        ]}
      />
      {preset === "custom" && (
        <ManyField
          id="key-scopes"
          list
          label={<Trans>Scopes</Trans>}
          error={scopes.length === 0 && <Trans>Pick at least one scope.</Trans>}
          value={scopes}
          options={allowed.map((s) => [s, text.scope[s]])}
          onChange={setCustom}
        />
      )}
      <TextField
        id="key-expiry"
        label={<Trans>Expires (optional)</Trans>}
        hint={<Trans>The key stops working at the end of this day.</Trans>}
        type="date"
        min={today}
        value={expiry}
        onChange={setExpiry}
      />
    </LinkForm>
  )
}
