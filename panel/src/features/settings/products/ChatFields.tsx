import { Trans, useLingui } from "@lingui/react/macro"

import { CheckLine } from "@/components/SettingsBlocks"
import { FieldDescription } from "@/components/ui/field"
import { AreaField, ManyField, PickField, SwitchField } from "@/features/settings/inputs"
import type { AppForm } from "@/features/settings/products/appForm"
import {
  PRE_CHAT_FIELDS,
  PRE_CHAT_TIMINGS,
  type ChatField,
  type ChatForm,
  type ChatInputResult,
} from "@/features/settings/products/chatForm"
import { GREETING_MAX, greetingMissing } from "@/features/settings/products/greetings"
import { Note } from "@/features/settings/Note"
import type { ChatPreChatField, ChatPreChatTiming } from "@/lib/api"
import { PLATFORMS, useEnumText } from "@/lib/enums"

export function OriginsField({
  f,
  set,
  input,
  refused,
  disabled,
}: {
  f: ChatForm
  set: (p: Partial<ChatForm>) => void
  input: ChatInputResult
  refused: boolean
  disabled?: boolean
}) {
  const notOrigins = input.ok ? "" : input.bad.join(", ")
  const error = refused ? (
    <Trans>Use origins such as https://www.example.com, without a path.</Trans>
  ) : notOrigins ? (
    <Trans>Not an origin: {notOrigins}. Use scheme and host only, such as https://www.example.com.</Trans>
  ) : !input.ok && input.tooMany ? (
    <Trans>List at most 20 origins.</Trans>
  ) : (
    !input.ok && f.touched && <Trans>Add at least one origin.</Trans>
  )
  return (
    <AreaField
      id="chat-origins"
      label={<Trans>Website addresses</Trans>}
      hint={<Trans>One per line, 1 to 20. Only pages on these origins can use the widget.</Trans>}
      error={error}
      rows={3}
      disabled={disabled}
      spellCheck={false}
      placeholder={"https://www.example.com\nhttps://app.example.com"}
      value={f.origins}
      onChange={(origins) => set({ origins })}
    />
  )
}

export function AnonymousField({
  f,
  set,
  disabled,
}: {
  f: ChatForm
  set: (p: Partial<ChatForm>) => void
  disabled?: boolean
}) {
  return (
    <SwitchField
      id="chat-anonymous"
      label={<Trans>Allow anonymous visitors</Trans>}
      hint={<Trans>Visitors can chat without an identity token from your backend.</Trans>}
      checked={f.allowAnonymous}
      disabled={disabled}
      onChange={(allowAnonymous) => set({ allowAnonymous })}
    />
  )
}

export function GreetingField({
  f,
  set,
  refused,
  detail,
  disabled,
}: {
  f: ChatForm
  set: (p: Partial<ChatForm>) => void
  refused: boolean
  detail?: string
  disabled?: boolean
}) {
  const { t } = useLingui()
  const missing = greetingMissing(f.greeting, f.greetings)
  const error =
    missing || detail?.includes("is required when greeting_translations is set") ? (
      <Trans>This greeting has translations, so it cannot be empty.</Trans>
    ) : (
      <Trans>Use at most 500 characters.</Trans>
    )
  return (
    <AreaField
      id="chat-greeting"
      label={<Trans>Greeting</Trans>}
      hint={<Trans>Shown before the first message. The product's greeting when empty.</Trans>}
      error={(refused || missing) && error}
      rows={2}
      disabled={disabled}
      maxLength={GREETING_MAX}
      placeholder={t`Hi! How can we help?`}
      value={f.greeting}
      onChange={(greeting) => set({ greeting })}
    />
  )
}

export function PreChatFields({
  f,
  set,
  refused,
  detail,
  noEmailChannel,
  disabled,
}: {
  f: ChatForm
  set: (p: Partial<ChatForm>) => void
  refused: ChatField | null
  detail?: string
  noEmailChannel: boolean
  disabled?: boolean
}) {
  const { t } = useLingui()
  const asks: Record<ChatPreChatField, string> = { off: t`Off`, optional: t`Optional`, required: t`Required` }
  const times: Record<ChatPreChatTiming, string> = {
    before_first_message: t`Before the first message`,
    after_first_message: t`After the first message`,
  }
  const options = PRE_CHAT_FIELDS.map((x) => [x, asks[x]] as const)
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <PickField
          id="chat-ask-name"
          label={<Trans>Ask for name</Trans>}
          error={refused === "pre_chat.name" && detail}
          disabled={disabled}
          value={f.askName}
          options={options}
          onChange={(askName) => set({ askName })}
        />
        <PickField
          id="chat-ask-email-field"
          label={<Trans>Ask for e-mail</Trans>}
          error={refused === "pre_chat.email" && detail}
          disabled={disabled}
          value={f.askEmail}
          options={options}
          onChange={(askEmail) => set({ askEmail })}
        />
        <PickField
          id="chat-ask-when"
          label={<Trans>When to ask</Trans>}
          error={refused === "pre_chat.timing" && detail}
          disabled={disabled || (f.askName === "off" && f.askEmail === "off")}
          value={f.askWhen}
          options={PRE_CHAT_TIMINGS.map((x) => [x, times[x]] as const)}
          onChange={(askWhen) => set({ askWhen })}
        />
      </div>
      <FieldDescription>
        <Trans>Only anonymous visitors are asked, and only for what is not known yet.</Trans>
      </FieldDescription>
      <CheckLine
        id="chat-ask-email"
        title={<Trans>Ask for an e-mail address when offline</Trans>}
        hint={<Trans>When nobody is available, the window asks where to send the reply.</Trans>}
        checked={f.askEmailOffline}
        disabled={disabled}
        onChange={(askEmailOffline) => set({ askEmailOffline })}
      />
      {noEmailChannel && (f.askEmail !== "off" || f.askEmailOffline) && (
        <Note>
          <Trans>Add an e-mail channel so replies can reach this address.</Trans>
        </Note>
      )}
    </>
  )
}

export function AppFields({ f, set }: { f: AppForm; set: (p: Partial<AppForm>) => void }) {
  const text = useEnumText()
  return (
    <>
      <ManyField
        id="app-platforms"
        label={<Trans>Platforms</Trans>}
        error={f.platforms.length === 0 && <Trans>Pick at least one platform.</Trans>}
        value={f.platforms}
        options={PLATFORMS.map((p) => [p, text.platform[p]] as const)}
        onChange={(platforms) => set({ platforms })}
      />
      <SwitchField
        id="app-anonymous"
        label={<Trans>Allow anonymous users</Trans>}
        hint={
          <Trans>People who are not signed in to your app can write without an identity token from your backend.</Trans>
        }
        checked={f.allowAnonymous}
        onChange={(allowAnonymous) => set({ allowAnonymous })}
      />
      <SwitchField
        id="app-ask-email"
        label={<Trans>Ask for e-mail</Trans>}
        hint={
          <Trans>
            When nobody is available, signed-out users are asked for an address so replies reach them. Needs an e-mail
            channel in the product.
          </Trans>
        }
        checked={f.askEmail}
        onChange={(askEmail) => set({ askEmail })}
      />
    </>
  )
}
