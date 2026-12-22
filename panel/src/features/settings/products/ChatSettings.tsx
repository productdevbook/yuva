import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { CheckLine, RadioList } from "@/components/SettingsBlocks"
import { ColorField } from "@/features/settings/ColorField"
import { AreaField, PickField } from "@/features/settings/inputs"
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
import { SeenOrigins } from "@/features/settings/products/SeenOrigins"
import type { Channel, ChatLauncherPosition, DiscussionMode } from "@/lib/api"

type ChatProps = { f: ChatForm; set: (p: Partial<ChatForm>) => void; bad: ReturnType<typeof chatErrorField> }

function ChatSection({
  channel,
  id,
  title,
  text,
  note,
  children,
}: {
  channel: Channel
  id?: string
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  children: (p: ChatProps & { input: ReturnType<typeof chatChannelInput> }) => React.ReactNode
}) {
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
  return (
    <SaveCard
      id={id}
      title={title}
      text={text}
      note={note}
      changed={changed}
      saving={patch.isPending}
      error={bad ? null : patch.error}
      onCancel={() => {
        patch.reset()
        setDraft({})
      }}
      onSave={() => {
        set({ touched: true })
        if (input.ok) patch.mutate({ chat: input.value }, { onSuccess: () => setDraft({}) })
      }}
    >
      {children({ f, set, bad, input })}
    </SaveCard>
  )
}

export function ChatSettings({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const positions: Record<ChatLauncherPosition, string> = { right: t`Bottom right`, left: t`Bottom left` }
  const modeHint: Record<DiscussionMode, React.ReactNode> = {
    off: <Trans>No discussions under the pages of these sites.</Trans>,
    moderated: (
      <Trans>
        A reader's posts wait for a member until one of theirs is approved. Signed-in users of your app publish at once.
      </Trans>
    ),
    open: <Trans>Everyone's posts are published at once, except those of authors you marked as spam.</Trans>,
  }
  const modes: Record<DiscussionMode, React.ReactNode> = {
    off: <Trans>Off</Trans>,
    moderated: <Trans>Moderated</Trans>,
    open: <Trans>Open</Trans>,
  }
  return (
    <>
      <ChatSection
        channel={channel}
        id="sites"
        title={<Trans>Website addresses</Trans>}
        text={<Trans>The chat window opens only on pages from these origins. One per line, 1 to 20.</Trans>}
        note={<Trans>Only scheme and host, such as https://www.example.com.</Trans>}
      >
        {({ f, set, bad, input }) => <OriginsField f={f} set={set} input={input} refused={bad === "allowed_origins"} />}
      </ChatSection>
      <SeenOrigins channel={channel} />
      <ChatSection
        channel={channel}
        id="visitors"
        title={<Trans>Visitors</Trans>}
        text={<Trans>Who can write, and what happens when nobody is available.</Trans>}
        note={<Trans>Without anonymous visitors, only users signed in with an identity token can write.</Trans>}
      >
        {({ f, set }) => (
          <>
            <AnonymousField f={f} set={set} />
            <CheckLine
              id="chat-ask-email"
              title={<Trans>Ask for an e-mail address when offline</Trans>}
              hint={<Trans>When nobody is available, the window asks where to send the reply.</Trans>}
              checked={f.askEmailOffline}
              onChange={(askEmailOffline) => set({ askEmailOffline })}
            />
          </>
        )}
      </ChatSection>
      <ChatSection
        channel={channel}
        id="appearance"
        title={<Trans>Appearance</Trans>}
        text={<Trans>The chat button and the first screen of the window.</Trans>}
        note={<Trans>Greeting up to 500 characters.</Trans>}
      >
        {({ f, set, bad }) => (
          <>
            <AreaField
              id="chat-greeting"
              label={<Trans>Greeting</Trans>}
              hint={<Trans>Shown before the first message. The product's greeting when empty.</Trans>}
              error={bad === "greeting" && <Trans>Use at most 500 characters.</Trans>}
              rows={2}
              maxLength={500}
              placeholder={t`Hi! How can we help?`}
              value={f.greeting}
              onChange={(greeting) => set({ greeting })}
            />
            <div className="max-w-xs">
              <PickField
                id="chat-position"
                label={<Trans>Launcher position</Trans>}
                value={f.position}
                options={POSITIONS.map((x) => [x, positions[x]] as const)}
                onChange={(position) => set({ position })}
              />
            </div>
            <CheckLine
              id="chat-custom-color"
              title={<Trans>Use a custom launcher color</Trans>}
              hint={<Trans>Off, the button takes the product's colour.</Trans>}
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
          </>
        )}
      </ChatSection>
      <ChatSection
        channel={channel}
        id="discussions"
        title={<Trans>Documentation discussions</Trans>}
        text={<Trans>What readers write under the pages of your documentation site.</Trans>}
        note={<Trans>Does not change the website chat.</Trans>}
      >
        {({ f, set }) => (
          <RadioList<DiscussionMode>
            id="chat-discussions"
            label={t`Documentation discussions`}
            value={f.discussions}
            onChange={(discussions) => set({ discussions })}
            options={DISCUSSION_MODES.map((x) => ({ value: x, title: modes[x], hint: modeHint[x] }))}
          />
        )}
      </ChatSection>
      <ChatSection
        channel={channel}
        id="updates"
        title={<Trans>Updates count</Trans>}
        text={<Trans>The chat button can show how many What's new entries are unread while no message is.</Trans>}
        note={<Trans>The Home of the window always shows the count.</Trans>}
      >
        {({ f, set }) => (
          <CheckLine
            id="chat-updates"
            title={<Trans>Show the number of new updates on the chat button</Trans>}
            checked={f.announceUpdates}
            onChange={(announceUpdates) => set({ announceUpdates })}
          />
        )}
      </ChatSection>
    </>
  )
}

export function AppSettings({ channel }: { channel: Channel }) {
  const patch = usePatchChannel(channel)
  const [draft, setDraft] = useState<Partial<AppForm>>({})
  const base = appForm(channel.app)
  const f: AppForm = { ...base, ...draft }
  const input = appChannelInput(f)
  return (
    <SaveCard
      title={<Trans>Access</Trans>}
      text={<Trans>The platforms the app is published on and who can write.</Trans>}
      note={<Trans>Pick at least one platform.</Trans>}
      onCancel={() => setDraft({})}
      changed={
        f.allowAnonymous !== base.allowAnonymous || f.platforms.toSorted().join() !== base.platforms.toSorted().join()
      }
      ready={!!input}
      saving={patch.isPending}
      error={patch.error}
      onSave={() => input && patch.mutate({ app: input }, { onSuccess: () => setDraft({}) })}
    >
      <AppFields f={f} set={(p) => setDraft((d) => ({ ...d, ...p }))} />
    </SaveCard>
  )
}
