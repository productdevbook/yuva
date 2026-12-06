import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { ColorField } from "@/features/settings/ColorField"
import { AreaField, PickField, SwitchField } from "@/features/settings/inputs"
import { appChannelInput, appForm, type AppForm } from "@/features/settings/products/appForm"
import { useLatestChannel, usePatchChannel } from "@/features/settings/products/channelQueries"
import { AnonymousField, AppFields, OriginsField } from "@/features/settings/products/ChatFields"
import {
  chatChannelInput,
  chatErrorField,
  chatForm,
  DISCUSSION_MODES,
  POSITIONS,
  type ChatForm,
} from "@/features/settings/products/chatForm"
import type { Channel, ChatLauncherPosition, DiscussionMode } from "@/lib/api"

export function ChatSettings({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const patch = usePatchChannel(channel)
  const latest = useLatestChannel(channel)
  const [draft, setDraft] = useState<Partial<ChatForm>>({})
  const base = chatForm(channel.chat)
  const f: ChatForm = { ...base, ...draft }
  const changed = (Object.keys(draft) as (keyof ChatForm)[]).some((k) => k !== "touched" && draft[k] !== base[k])
  const input = chatChannelInput({ ...chatForm(latest().chat), ...draft })
  const bad = chatErrorField(patch.error)
  const set = (p: Partial<ChatForm>) => {
    patch.reset()
    setDraft((d) => ({ ...d, ...p }))
  }
  const positions: Record<ChatLauncherPosition, string> = { right: t`Bottom right`, left: t`Bottom left` }
  const modes: Record<DiscussionMode, string> = { off: t`Off`, moderated: t`Moderated`, open: t`Open` }
  const modeHint: Record<DiscussionMode, React.ReactNode> = {
    off: <Trans>No discussions under the pages of these sites.</Trans>,
    moderated: (
      <Trans>
        A reader's posts wait for a member until one of theirs is approved. Signed-in users of your app publish at once.
      </Trans>
    ),
    open: <Trans>Everyone's posts are published at once, except those of authors you marked as spam.</Trans>,
  }
  return (
    <SettingsPart title={<Trans>Chat</Trans>}>
      <SaveForm
        changed={changed}
        saving={patch.isPending}
        error={bad ? null : patch.error}
        onSave={() => {
          set({ touched: true })
          if (input.ok) patch.mutate({ chat: input.value }, { onSuccess: () => setDraft({}) })
        }}
      >
        <OriginsField f={f} set={set} input={input} refused={bad === "allowed_origins"} />
        <AnonymousField f={f} set={set} />
        <SwitchField
          id="chat-ask-email"
          label={<Trans>Ask for an e-mail address when offline</Trans>}
          hint={<Trans>When nobody is available, the widget asks where to send the reply.</Trans>}
          checked={f.askEmailOffline}
          onChange={(askEmailOffline) => set({ askEmailOffline })}
        />
        <AreaField
          id="chat-greeting"
          label={<Trans>Greeting</Trans>}
          hint={<Trans>Shown before the first message. The inbox greeting when empty.</Trans>}
          error={bad === "greeting" && <Trans>Use at most 500 characters.</Trans>}
          rows={2}
          maxLength={500}
          placeholder={t`Hi! How can we help?`}
          value={f.greeting}
          onChange={(greeting) => set({ greeting })}
        />
        <PickField
          id="chat-position"
          label={<Trans>Launcher position</Trans>}
          value={f.position}
          options={POSITIONS.map((x) => [x, positions[x]] as const)}
          onChange={(position) => set({ position })}
        />
        <SwitchField
          id="chat-custom-color"
          label={<Trans>Use a custom launcher color</Trans>}
          checked={f.customColor}
          onChange={(customColor) => set({ customColor })}
        />
        {f.customColor && (
          <ColorField
            id="chat-color"
            label={<Trans>Launcher color</Trans>}
            value={f.color}
            onChange={(color) => set({ color })}
          />
        )}
        <PickField
          id="chat-discussions"
          label={<Trans>Discussions on documentation pages</Trans>}
          hint={modeHint[f.discussions]}
          value={f.discussions}
          options={DISCUSSION_MODES.map((x) => [x, modes[x]] as const)}
          onChange={(discussions) => set({ discussions })}
        />
        <SwitchField
          id="chat-updates"
          label={<Trans>Show the number of new updates on the chat button</Trans>}
          hint={
            <Trans>
              The What’s new count shows on the chat button while no messages are unread. The widget’s Home always shows
              it.
            </Trans>
          }
          checked={f.announceUpdates}
          onChange={(announceUpdates) => set({ announceUpdates })}
        />
      </SaveForm>
    </SettingsPart>
  )
}

export function AppSettings({ channel }: { channel: Channel }) {
  const patch = usePatchChannel(channel)
  const [draft, setDraft] = useState<Partial<AppForm>>({})
  const base = appForm(channel.app)
  const f: AppForm = { ...base, ...draft }
  const input = appChannelInput(f)
  return (
    <SettingsPart title={<Trans>Access</Trans>}>
      <SaveForm
        changed={
          f.allowAnonymous !== base.allowAnonymous || f.platforms.toSorted().join() !== base.platforms.toSorted().join()
        }
        ready={!!input}
        saving={patch.isPending}
        error={patch.error}
        onSave={() => input && patch.mutate({ app: input }, { onSuccess: () => setDraft({}) })}
      >
        <AppFields f={f} set={(p) => setDraft((d) => ({ ...d, ...p }))} />
      </SaveForm>
    </SettingsPart>
  )
}
