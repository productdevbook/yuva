import { Trans } from "@lingui/react/macro"

import { AreaField, ManyField, SwitchField } from "@/features/settings/inputs"
import type { AppForm } from "@/features/settings/products/appForm"
import type { ChatForm, ChatInputResult } from "@/features/settings/products/chatForm"
import { PLATFORMS, useEnumText } from "@/lib/enums"

export function OriginsField({
  f,
  set,
  input,
  refused,
}: {
  f: ChatForm
  set: (p: Partial<ChatForm>) => void
  input: ChatInputResult
  refused: boolean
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
      spellCheck={false}
      placeholder={"https://www.example.com\nhttps://app.example.com"}
      value={f.origins}
      onChange={(origins) => set({ origins })}
    />
  )
}

export function AnonymousField({ f, set }: { f: ChatForm; set: (p: Partial<ChatForm>) => void }) {
  return (
    <SwitchField
      id="chat-anonymous"
      label={<Trans>Allow anonymous visitors</Trans>}
      hint={<Trans>Visitors can chat without an identity token from your backend.</Trans>}
      checked={f.allowAnonymous}
      onChange={(allowAnonymous) => set({ allowAnonymous })}
    />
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
    </>
  )
}
