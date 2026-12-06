import { Trans, useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { AreaField, PickField, SwitchField, TextField } from "@/features/settings/inputs"
import { Note, OutLink } from "@/features/settings/Note"
import { usePatchChannel } from "@/features/settings/products/channelQueries"
import type { AppPushInput, Channel } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDateTime } from "@/lib/format"

const GUIDE = "https://github.com/productdevbook/yuva/blob/main/docs/mobile.md#push-sent-by-yuva"

type Environment = "sandbox" | "production"

function SecretFile({
  id,
  label,
  placeholder,
  accept,
  value,
  onChange,
}: {
  id: string
  label: React.ReactNode
  placeholder: string
  accept: string
  value: string
  onChange: (value: string) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  return (
    <>
      <AreaField
        id={id}
        label={label}
        rows={4}
        spellCheck={false}
        autoComplete="off"
        dir="ltr"
        className="max-h-40 font-mono"
        placeholder={placeholder}
        value={value}
        onChange={onChange}
      />
      <input
        ref={file}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => {
          const picked = e.target.files?.[0]
          e.target.value = ""
          if (picked) void picked.text().then(onChange)
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-auto! self-start"
        onClick={() => file.current?.click()}
      >
        <Trans>Upload file</Trans>
      </Button>
    </>
  )
}

function Stored({ text, onReplace, onRemove }: { text: React.ReactNode; onReplace: () => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="me-auto">{text}</span>
      <Button type="button" variant="outline" size="sm" onClick={onReplace}>
        <Trans>Replace</Trans>
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
        <Trans>Remove</Trans>
      </Button>
    </div>
  )
}

export function Push({ channel }: { channel: Channel }) {
  const { t, i18n } = useLingui()
  const patch = usePatchChannel(channel)
  const drop = usePatchChannel(channel)
  const [confirm, dialog] = useConfirm()
  const push = channel.app!.push
  const base = {
    enabled: push.enabled,
    showContent: push.show_content,
    keyId: push.apns.key_id ?? "",
    teamId: push.apns.team_id ?? "",
    bundleId: push.apns.bundle_id ?? "",
    environment: (push.apns.environment ?? "production") as Environment,
  }
  const [draft, setDraft] = useState<Partial<typeof base>>({})
  const [p8, setP8] = useState("")
  const [account, setAccount] = useState("")
  const [replacing, setReplacing] = useState<{ apns?: boolean; fcm?: boolean }>({})
  const f = { ...base, ...draft }
  const set = (p: typeof draft) => {
    patch.reset()
    setDraft((d) => ({ ...d, ...p }))
  }
  const apnsChanged =
    !!p8.trim() ||
    (push.apns.set && (["keyId", "teamId", "bundleId", "environment"] as const).some((k) => f[k].trim() !== base[k]))
  const changed = f.enabled !== base.enabled || f.showContent !== base.showContent || apnsChanged || !!account.trim()
  const save = () => {
    const input: AppPushInput = { enabled: f.enabled, show_content: f.showContent }
    if (apnsChanged)
      input.apns = {
        key_id: f.keyId.trim(),
        team_id: f.teamId.trim(),
        bundle_id: f.bundleId.trim(),
        environment: f.environment,
        ...(p8.trim() ? { private_key: p8.trim() } : {}),
      }
    if (account.trim()) input.fcm = { service_account: account.trim() }
    patch.mutate(
      { app: { push: input } },
      {
        onSuccess: () => {
          setDraft({})
          setP8("")
          setAccount("")
          setReplacing({})
          patch.reset()
        },
      }
    )
  }
  const remove = (title: string, description: string, input: AppPushInput) =>
    confirm({ title, description, confirm: t`Remove`, run: () => drop.mutate({ app: { push: input } }) })
  const id = (key: "keyId" | "teamId" | "bundleId", label: React.ReactNode) => (
    <TextField
      id={`push-${key}`}
      label={label}
      dir="ltr"
      autoComplete="off"
      value={f[key]}
      onChange={(v) => set({ [key]: v })}
    />
  )
  return (
    <SettingsPart
      title={<Trans>Push notifications</Trans>}
      text={<Trans>Let Yuva send the reply push to your app's users.</Trans>}
    >
      <OutLink href={GUIDE}>
        <Trans>Read the guide</Trans>
      </OutLink>
      {push.last_error && (
        <Note danger title={push.last_error}>
          {push.last_error_at && formatDateTime(push.last_error_at, i18n.locale)}
        </Note>
      )}
      <SaveForm changed={changed} saving={patch.isPending} error={patch.error} onSave={save}>
        <SwitchField
          id="push-enabled"
          label={<Trans>Send push notifications from Yuva</Trans>}
          hint={
            <Trans>
              Off: your backend sends its own push from the message webhook, as before. On: Yuva pushes a reply to the
              contact's devices when the app is not connected.
            </Trans>
          }
          checked={f.enabled}
          onChange={(enabled) => set({ enabled })}
        />
        <SwitchField
          id="push-content"
          label={<Trans>Show message text in the notification</Trans>}
          hint={<Trans>Off: the notification only says there is a new reply, in the contact's language.</Trans>}
          checked={f.showContent}
          onChange={(showContent) => set({ showContent })}
        />
        <h3 className="text-sm font-medium">
          <Trans>iOS (APNs)</Trans>
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {id("keyId", <Trans>Key ID</Trans>)}
          {id("teamId", <Trans>Team ID</Trans>)}
          {id("bundleId", <Trans>Bundle ID</Trans>)}
          <PickField
            id="push-environment"
            label={<Trans>Environment</Trans>}
            value={f.environment}
            options={[
              ["production", t`Production`],
              ["sandbox", t`Sandbox (development builds)`],
            ]}
            onChange={(environment) => set({ environment })}
          />
        </div>
        {push.apns.set && !replacing.apns ? (
          <Stored
            text={<Trans>Key set</Trans>}
            onReplace={() => setReplacing((r) => ({ ...r, apns: true }))}
            onRemove={() =>
              remove(t`Remove the APNs key?`, t`iOS devices get no push from Yuva until you add a key again.`, {
                apns: { private_key: "" },
              })
            }
          />
        ) : (
          <SecretFile
            id="push-p8"
            label={<Trans>Token key (.p8)</Trans>}
            placeholder="-----BEGIN PRIVATE KEY-----"
            accept=".p8,.pem,text/plain"
            value={p8}
            onChange={setP8}
          />
        )}
        <h3 className="text-sm font-medium">
          <Trans>Android (FCM)</Trans>
        </h3>
        {push.fcm.set && !replacing.fcm ? (
          <>
            <Stored
              text={<Trans>Service account set</Trans>}
              onReplace={() => setReplacing((r) => ({ ...r, fcm: true }))}
              onRemove={() =>
                remove(
                  t`Remove the FCM service account?`,
                  t`Android devices get no push from Yuva until you add one again.`,
                  { fcm: { service_account: "" } }
                )
              }
            />
            <Facts
              rows={[
                [t`Project`, push.fcm.project_id],
                [t`Account`, push.fcm.client_email],
              ]}
            />
          </>
        ) : (
          <SecretFile
            id="push-fcm"
            label={<Trans>Service account (JSON)</Trans>}
            placeholder='{"type": "service_account", …}'
            accept=".json,application/json"
            value={account}
            onChange={setAccount}
          />
        )}
      </SaveForm>
      <ErrorAlert error={drop.error} />
      {dialog}
    </SettingsPart>
  )
}
