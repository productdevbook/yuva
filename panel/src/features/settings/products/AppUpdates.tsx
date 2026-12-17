import { Trans, useLingui } from "@lingui/react/macro"
import { EyeIcon } from "lucide-react"
import { useState } from "react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { CardPreview, SaveCard } from "@/components/SettingsCard"
import { Field, FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupText, InputGroupTextarea } from "@/components/ui/input-group"
import { SwitchField, TextField } from "@/features/settings/inputs"
import {
  cleanMessage,
  fallbackLanguage,
  isAbove,
  MAX_MESSAGE_LANGUAGES,
  MESSAGE_MAX,
  sameMessage,
  updateFields,
  updatesInput,
  updatesRefusal,
  updateValues,
  validUpdateValue,
  type UpdateField,
  type UpdateValues,
} from "@/features/settings/products/updatesForm"
import { usePatchChannel } from "@/features/settings/products/channelQueries"
import { UpdatePreview } from "@/features/settings/products/UpdatePreview"
import type { Channel } from "@/lib/api"
import { PLATFORMS, useEnumText } from "@/lib/enums"
import { formatRelative, useLanguageName } from "@/lib/format"
import { useAllInboxes } from "@/lib/workspace"

type Draft = { prompt?: boolean; message?: Record<string, string>; values: Partial<UpdateValues> }

function StoreVersion({ channel }: { channel: Channel }) {
  const { i18n } = useLingui()
  const { ios } = channel.app!.updates
  const version = ios.latest_version
  const when = ios.checked_at && formatRelative(ios.checked_at, i18n.locale)
  const named = ios.app_store_url || channel.app!.push.apns.bundle_id
  if (!version && (when || !named)) return null
  return (
    <p role="status" className="text-sm">
      {version ? (
        <>
          <Trans>Last version found in the App Store: {version}</Trans>
          {when && (
            <span className="text-muted-foreground">
              {" · "}
              <Trans>checked {when}</Trans>
            </span>
          )}
        </>
      ) : (
        <Trans>Yuva reads the version from the App Store within a few minutes.</Trans>
      )}
    </p>
  )
}

function Message({
  message,
  main,
  extra,
  onAdd,
  onChange,
}: {
  message: Record<string, string>
  main: string
  extra: string[]
  onAdd: (lang: string) => void
  onChange: (message: Record<string, string>) => void
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  const shown = [...new Set([main, ...Object.keys(message), ...extra])]
  const fallback = fallbackLanguage(cleanMessage(message), main)
  const other = fallback && language(fallback)
  return (
    <FieldSet className="gap-3">
      <FieldLegend variant="label">
        <Trans>Message</Trans>
      </FieldLegend>
      <FieldDescription>
        <Trans>Up to 300 characters. Leave it empty to show Yuva's own text in each person's language.</Trans>{" "}
        {other && <Trans>People whose language is not listed here see this text: {other}.</Trans>}
      </FieldDescription>
      {shown.map((lang) => (
        <Field key={lang}>
          <InputGroup>
            {shown.length > 1 && (
              <InputGroupAddon align="block-start">
                <InputGroupText>{language(lang)}</InputGroupText>
              </InputGroupAddon>
            )}
            <InputGroupTextarea
              rows={2}
              dir="auto"
              maxLength={MESSAGE_MAX}
              aria-label={`${t`Message`}: ${language(lang)}`}
              value={message[lang] ?? ""}
              onChange={(e) => onChange({ ...message, [lang]: e.target.value })}
            />
          </InputGroup>
        </Field>
      ))}
      {shown.length < MAX_MESSAGE_LANGUAGES && (
        <div className="w-full max-w-64">
          <LanguagePicker
            key={shown.length}
            label={t`Add a language`}
            value=""
            exclude={shown}
            onChange={(lang) => onAdd(lang.toLowerCase())}
          />
        </div>
      )}
    </FieldSet>
  )
}

export function AppUpdates({ channel }: { channel: Channel }) {
  const text = useEnumText()
  const patch = usePatchChannel(channel)
  const inbox = useAllInboxes().data?.find((x) => x.id === channel.inbox_id)
  const main = (inbox?.default_locale ?? "en").toLowerCase()
  const app = channel.app!
  const { ios } = app.updates
  const base = updateValues(app.updates)
  const [draft, setDraft] = useState<Draft>({ values: {} })
  const [extra, setExtra] = useState<string[]>([])
  const [checked, setChecked] = useState<UpdateField[]>([])

  const platforms = PLATFORMS.filter((p) => app.platforms.includes(p))
  const shown = updateFields(platforms)
  const values = { ...base, ...draft.values }
  const prompt = draft.prompt ?? app.updates.prompt
  const message = draft.message ?? app.updates.message
  const cleaned = cleanMessage(message)
  const changedFields = shown.filter((f) => values[f].trim() !== base[f])
  const messageChanged = !sameMessage(message, app.updates.message)
  const promptChanged = prompt !== app.updates.prompt
  const refusal = updatesRefusal(patch.error, shown)
  const sameLink = !changedFields.includes("ios.app_store_url")

  const reset = () => {
    setDraft({ values: {} })
    setExtra([])
    setChecked([])
  }
  const edit = (p: Partial<Draft>) => {
    patch.reset()
    setDraft((d) => ({ ...d, ...p }))
  }
  const save = () => {
    setChecked(shown)
    if (!changedFields.every((f) => validUpdateValue(f, values[f]))) return
    patch.mutate(
      {
        app: {
          updates: updatesInput(changedFields, values, {
            ...(promptChanged ? { prompt } : {}),
            ...(messageChanged ? { message: cleaned } : {}),
          }),
        },
      },
      { onSuccess: reset }
    )
  }

  const errorOf = (field: UpdateField): React.ReactNode => {
    const code = refusal?.field === field ? refusal.code : undefined
    if (code === "rate_limited")
      return <Trans>The App Store was asked too often. Wait a minute, then save again.</Trans>
    if (code === "minimum_above_latest")
      return (
        <Trans>
          This is above the version in the store. Everyone would be locked out, with no newer version to update to.
        </Trans>
      )
    if (code === "latest_version_unknown")
      return field.startsWith("ios") ? (
        <Trans>
          Yuva does not know your version in the App Store. Add a working App Store link first, or leave this empty.
        </Trans>
      ) : (
        <Trans>Enter the version on Google Play first, or leave this empty.</Trans>
      )
    if (code || (checked.includes(field) && !validUpdateValue(field, values[field])))
      return field === "ios.app_store_url" ? (
        <Trans>Use the link of your app's page, such as https://apps.apple.com/app/id123456789.</Trans>
      ) : (
        <Trans>Use numbers separated by dots, such as 2.4.0.</Trans>
      )
    if (field === "ios.app_store_url" && sameLink && ios.checked_at && ios.last_error)
      return (
        <>
          <Trans>Yuva could not read the version from the App Store. Add or check the link to your app's page.</Trans>
          <span dir="ltr" lang="en" className="block text-[13px] text-muted-foreground">
            {ios.last_error}
          </span>
        </>
      )
    return undefined
  }
  const input = (field: UpdateField, label: React.ReactNode, hint: React.ReactNode) => (
    <TextField
      id={`updates-${field.replace(".", "-")}`}
      label={label}
      hint={hint}
      error={errorOf(field)}
      dir="ltr"
      autoComplete="off"
      spellCheck={false}
      maxLength={field === "ios.app_store_url" ? 500 : 50}
      value={values[field]}
      onChange={(v) => edit({ values: { ...draft.values, [field]: v } })}
      onBlur={() => setChecked((c) => (c.includes(field) ? c : [...c, field]))}
    />
  )
  const minimum = (field: UpdateField) =>
    input(
      field,
      <Trans>Minimum version</Trans>,
      <Trans>
        People with an older version are locked out of the app until they update. Leave it empty to lock nobody out.
      </Trans>
    )
  const latest = ios.latest_version
  const pulled = latest && ios.minimum_version && isAbove(ios.minimum_version, latest)

  return (
    <SaveCard
      id="updates"
      title={<Trans>App updates</Trans>}
      text={<Trans>Tell people who use an older version of your app that a newer one is in the store.</Trans>}
      note={<Trans>Works only in versions of your app built with a Yuva SDK that can show update messages.</Trans>}
      changed={promptChanged || messageChanged || changedFields.length > 0}
      saving={patch.isPending}
      error={refusal ? null : patch.error}
      onSave={save}
      onCancel={() => {
        patch.reset()
        reset()
      }}
      preview={
        <CardPreview icon={<EyeIcon />} label={<Trans>How the customer sees it</Trans>}>
          <UpdatePreview prompt={prompt} message={cleaned[fallbackLanguage(cleaned, main) ?? ""]} />
        </CardPreview>
      }
    >
      <SwitchField
        id="updates-prompt"
        label={<Trans>Show a message when a newer version is out</Trans>}
        hint={<Trans>People can close it and keep using the app. It comes back only for the next version.</Trans>}
        checked={prompt}
        onChange={(on) => edit({ prompt: on })}
      />
      {platforms.map((platform) => (
        <FieldSet key={platform} className="gap-3">
          <FieldLegend variant="label">{text.platform[platform]}</FieldLegend>
          {platform === "ios" ? (
            <>
              {input(
                "ios.app_store_url",
                <Trans>App Store link</Trans>,
                <Trans>
                  The link of your app's page. Without it, Yuva looks in the US App Store for the bundle ID from Push
                  notifications.
                </Trans>
              )}
              {sameLink && <StoreVersion channel={channel} />}
              {minimum("ios.minimum_version")}
              {pulled && (
                <p role="status" className="text-sm text-warn">
                  <Trans>The App Store now has the older version {latest}, so nobody is locked out for now.</Trans>
                </p>
              )}
            </>
          ) : (
            <>
              {input(
                "android.latest_version",
                <Trans>Version on Google Play</Trans>,
                <Trans>Type it here after each release; Yuva cannot read it from Google Play.</Trans>
              )}
              {minimum("android.minimum_version")}
            </>
          )}
        </FieldSet>
      ))}
      <Message
        message={message}
        main={main}
        extra={extra}
        onAdd={(lang) => setExtra((x) => [...x, lang])}
        onChange={(m) => edit({ message: m })}
      />
    </SaveCard>
  )
}
