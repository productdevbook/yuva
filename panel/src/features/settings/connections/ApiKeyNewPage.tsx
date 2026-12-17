import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  API_KEY_PRESET_SCOPES,
  API_KEY_SCOPES,
  OWNER_ONLY_SCOPES,
  useApiText,
  WORKSPACE_WIDE_SCOPES,
  type ApiKeyPreset,
} from "@/features/settings/connections/apiText"
import { keepCreated } from "@/features/settings/connections/createdKey"
import { avatarValid, BotFields, type Bot } from "@/features/settings/connections/KeyFields"
import { Card, CardPreview, PreviewBox } from "@/components/SettingsCard"
import { CheckList, Optional, RadioList } from "@/components/SettingsBlocks"
import { idempotencyKey } from "@/features/settings/idempotency"
import { TextField } from "@/features/settings/inputs"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type ApiKeyCreate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useUnsaved } from "@/lib/unsaved"
import { newId } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export function ApiKeyNewPage() {
  const { t } = useLingui()
  const text = useApiText()
  const { navigate } = useRouter()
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
  const ready = !!bot.name.trim() && avatarValid(bot.avatar) && scopes.length > 0
  useUnsaved(!!bot.name.trim() && !create.isSuccess)
  const shownName = bot.botName.trim() || bot.name.trim() || t`Billing bot`
  const back = () => void navigate("/settings/api-keys")
  return (
    <SettingsPage
      part="api-keys"
      back={{ label: <Trans>API keys</Trans>, to: "/settings/api-keys" }}
      title={<Trans>New API key</Trans>}
      intro={
        <Trans>
          A server, script or bot connects to the Yuva API with this key. Products and permissions cannot be changed
          later.
        </Trans>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !create.isPending)
            create.mutate(undefined, {
              onSuccess: (r) => {
                keepCreated({ secret: r.secret, name: r.api_key.name })
                back()
              },
            })
        }}
      >
        <Card
          title={<Trans>Name and look</Trans>}
          foot={
            <p>
              <Trans>Name and bot name up to 200 characters. You can change all three later.</Trans>
            </p>
          }
          preview={
            <CardPreview label={<Trans>How its messages look</Trans>}>
              <PreviewBox>
                <div className="flex gap-2.5">
                  {bot.avatar.trim() && avatarValid(bot.avatar) ? (
                    <img src={bot.avatar.trim()} alt="" className="size-7 shrink-0 rounded-full object-cover" />
                  ) : (
                    <PersonAvatar name={shownName} size="sm" />
                  )}
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="flex items-center gap-2 text-[13px]">
                      <span className="font-medium">{shownName}</span>
                      <span className="rounded border px-1 text-[11px] text-muted-foreground">
                        <Trans>Bot</Trans>
                      </span>
                    </p>
                    <p className="text-[13px] text-muted-foreground">
                      <Trans>Hello, we sent your ticket again; it should arrive in a few minutes.</Trans>
                    </p>
                  </div>
                </div>
              </PreviewBox>
            </CardPreview>
          }
        >
          <BotFields bot={bot} autoFocus onChange={setBot} />
        </Card>
        {inboxes.length > 0 && (
          <Card
            title={<Trans>Products</Trans>}
            text={<Trans>The products the key sees. With none chosen it sees all of them.</Trans>}
            foot={
              <p>
                <Trans>Cannot be changed later.</Trans>
              </p>
            }
          >
            <CheckList
              id="key-inboxes"
              label={t`Products`}
              columns
              value={inboxIds}
              onChange={setInboxIds}
              options={inboxes.map((i) => ({ value: i.id, title: i.name }))}
            />
            {limited && (
              <p className="text-xs text-muted-foreground">
                <Trans>
                  A key limited to products cannot do workspace-wide work: products, webhooks, fields, automations,
                  analytics, trackers and imports, or reading the audit log.
                </Trans>
              </p>
            )}
          </Card>
        )}
        <Card
          title={<Trans>Access</Trans>}
          text={<Trans>What the key can do in Yuva.</Trans>}
          foot={
            <p>
              <Trans>Cannot be changed later; for other permissions you make a new key.</Trans>
            </p>
          }
          rows={
            preset !== "custom" && (
              <div className="flex flex-col gap-1.5 border-t px-4 py-3 sm:px-[18px]">
                <p className="text-xs font-medium text-muted-foreground">
                  <Plural value={scopes.length} one="It gets # permission" other="It gets # permissions" />
                </p>
                <ul className="flex flex-col gap-0.5 text-[13px]">
                  {scopes.map((s) => (
                    <li key={s}>{text.scope[s]}</li>
                  ))}
                </ul>
              </div>
            )
          }
        >
          <RadioList<ApiKeyPreset>
            id="key-preset"
            label={t`Access`}
            value={preset}
            onChange={setPreset}
            options={[
              {
                value: "read",
                title: t`Read only`,
                hint: t`Looks at conversations, contacts, products, lists, broadcasts and analytics; changes nothing.`,
              },
              {
                value: "support",
                title: t`Support bot`,
                hint: t`Answers and organises conversations, writes notes, keeps contacts and labels up to date.`,
              },
              {
                value: "everything",
                title: t`Everything`,
                hint: t`Every permission except those that must be chosen: deleting for good, sending broadcasts, the audit log.`,
              },
              { value: "custom", title: t`Custom`, hint: t`Choose each permission yourself.` },
            ]}
          />
          {preset === "custom" && (
            <div className="flex flex-col gap-1 border-t pt-3">
              <CheckList
                id="key-scopes"
                label={t`Permissions`}
                columns
                value={scopes}
                onChange={setCustom}
                options={allowed.map((s) => ({ value: s, title: text.scope[s] }))}
              />
              {scopes.length === 0 && (
                <p className="text-xs text-destructive">
                  <Trans>Choose at least one permission.</Trans>
                </p>
              )}
            </div>
          )}
        </Card>
        <Card
          title={
            <>
              <Trans>Expiry</Trans> <Optional />
            </>
          }
          text={<Trans>The key stops working at the end of this day.</Trans>}
          foot={
            <p>
              <Trans>Left empty, the key works until it is revoked.</Trans>
            </p>
          }
        >
          <TextField
            id="key-expiry"
            label={<span className="sr-only">{t`Expiry`}</span>}
            type="date"
            min={today}
            className="max-w-48"
            value={expiry}
            onChange={setExpiry}
          />
        </Card>
        <ErrorAlert error={create.error} />
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">
            <Trans>The secret is shown only once, right after it is made.</Trans>
          </p>
          <Button type="button" variant="outline" onClick={back}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="submit" disabled={!ready || create.isPending}>
            {create.isPending && <Spinner data-icon="inline-start" />}
            <Trans>Create key</Trans>
          </Button>
        </div>
      </form>
    </SettingsPage>
  )
}
