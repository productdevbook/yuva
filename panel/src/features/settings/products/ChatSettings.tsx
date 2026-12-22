import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { SaveCard } from "@/components/SettingsCard"
import { CheckLine, RadioList } from "@/components/SettingsBlocks"
import { ColorField } from "@/features/settings/ColorField"
import { PickField } from "@/features/settings/inputs"
import { appChannelInput, appForm, type AppForm } from "@/features/settings/products/appForm"
import { useLatestChannel, usePatchChannel } from "@/features/settings/products/channelQueries"
import {
  AnonymousField,
  AppFields,
  GreetingField,
  OriginsField,
  PreChatFields,
} from "@/features/settings/products/ChatFields"
import {
  chatChannelInput,
  chatErrorField,
  chatForm,
  isGreetingField,
  DISCUSSION_MODES,
  POSITIONS,
  type ChatField,
  type ChatForm,
} from "@/features/settings/products/chatForm"
import { GreetingLanguages } from "@/features/settings/products/GreetingLanguages"
import { greetingMissing, greetingsInvalid, sameGreetings } from "@/features/settings/products/greetings"
import { useInboxChannels } from "@/features/settings/products/inboxQueries"
import { SeenOrigins } from "@/features/settings/products/SeenOrigins"
import { ApiError, type Channel, type ChatLauncherPosition, type DiscussionMode } from "@/lib/api"
import { useSession } from "@/lib/session"

type ChatProps = {
  f: ChatForm
  set: (p: Partial<ChatForm>) => void
  bad: ChatField | null
  detail?: string
  disabled: boolean
}

function ChatSection({
  channel,
  id,
  title,
  text,
  note,
  fields = [],
  invalid,
  children,
}: {
  channel: Channel
  id?: string
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  fields?: ChatField[]
  invalid?: (f: ChatForm) => boolean
  children: (p: ChatProps & { input: ReturnType<typeof chatChannelInput> }) => React.ReactNode
}) {
  const { canManage } = useSession()
  const patch = usePatchChannel(channel)
  const latest = useLatestChannel(channel)
  const [draft, setDraft] = useState<Partial<ChatForm>>({})
  const base = chatForm(channel.chat)
  const f: ChatForm = { ...base, ...draft }
  const changed = (Object.keys(draft) as (keyof ChatForm)[]).some((k) =>
    k === "greetings" ? !sameGreetings(f.greetings, base.greetings) : k !== "touched" && draft[k] !== base[k]
  )
  const stored = latest().chat
  const input = chatChannelInput({ ...chatForm(stored), ...draft }, stored)
  const refused = chatErrorField(patch.error)
  const own = !!refused && (fields.includes(refused) || (fields.includes("greeting") && isGreetingField(refused)))
  const bad = own ? refused : null
  const detail = patch.error instanceof ApiError ? patch.error.detail : undefined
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
      ready={!invalid?.(f)}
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
      {children({ f, set, bad, detail, input, disabled: !canManage })}
    </SaveCard>
  )
}

export function ChatSettings({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const channels = useInboxChannels().find((x) => x.inbox.id === channel.inbox_id)?.channels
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
        fields={["allowed_origins"]}
      >
        {({ f, set, bad, input, disabled }) => (
          <OriginsField f={f} set={set} input={input} refused={bad === "allowed_origins"} disabled={disabled} />
        )}
      </ChatSection>
      <SeenOrigins channel={channel} />
      <ChatSection
        channel={channel}
        id="visitors"
        title={<Trans>Visitors</Trans>}
        text={<Trans>Who can write, and what happens when nobody is available.</Trans>}
        note={<Trans>Without anonymous visitors, only users signed in with an identity token can write.</Trans>}
        fields={["pre_chat.name", "pre_chat.email", "pre_chat.timing"]}
      >
        {({ f, set, bad, detail, disabled }) => (
          <>
            <AnonymousField f={f} set={set} disabled={disabled} />
            <PreChatFields
              f={f}
              set={set}
              refused={bad}
              detail={detail}
              noEmailChannel={!!channels && !channels.some((c) => c.kind === "email")}
              disabled={disabled}
            />
            <CheckLine
              id="chat-transcript"
              title={<Trans>Visitors can e-mail themselves the conversation</Trans>}
              hint={
                <Trans>
                  Sent only to an address they confirmed, and only while the inbox has an e-mail channel that can send.
                </Trans>
              }
              checked={f.transcript}
              disabled={disabled}
              onChange={(transcript) => set({ transcript })}
            />
          </>
        )}
      </ChatSection>
      <ChatSection
        channel={channel}
        id="notifications"
        title={<Trans>Notifications</Trans>}
        text={<Trans>How visitors notice a reply while the chat window is closed.</Trans>}
        note={<Trans>Each visitor can mute the sound.</Trans>}
      >
        {({ f, set, disabled }) => (
          <>
            <CheckLine
              id="chat-reply-preview"
              title={<Trans>Show a preview of new replies</Trans>}
              checked={f.replyPreview}
              disabled={disabled}
              onChange={(replyPreview) => set({ replyPreview })}
            />
            <CheckLine
              id="chat-reply-sound"
              title={<Trans>Play a sound for new replies</Trans>}
              checked={f.replySound}
              disabled={disabled}
              onChange={(replySound) => set({ replySound })}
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
        fields={["greeting"]}
        invalid={(f) => greetingMissing(f.greeting, f.greetings) || greetingsInvalid(f.greetings)}
      >
        {({ f, set, bad, detail, disabled }) => (
          <>
            <GreetingField f={f} set={set} refused={bad === "greeting"} detail={detail} disabled={disabled} />
            <GreetingLanguages
              id="chat-greeting"
              texts={f.greetings}
              refused={bad}
              detail={detail}
              disabled={disabled}
              onChange={(greetings) => set({ greetings })}
            />
            <div className="max-w-xs">
              <PickField
                id="chat-position"
                label={<Trans>Launcher position</Trans>}
                value={f.position}
                disabled={disabled}
                options={POSITIONS.map((x) => [x, positions[x]] as const)}
                onChange={(position) => set({ position })}
              />
            </div>
            <CheckLine
              id="chat-custom-color"
              title={<Trans>Use a custom launcher color</Trans>}
              hint={<Trans>Off, the button takes the product's colour.</Trans>}
              checked={f.customColor}
              disabled={disabled}
              onChange={(customColor) => set({ customColor })}
            />
            {f.customColor && (
              <ColorField
                id="chat-color"
                label={<Trans>Launcher color</Trans>}
                value={f.color}
                disabled={disabled}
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
        {({ f, set, disabled }) => (
          <RadioList<DiscussionMode>
            id="chat-discussions"
            label={t`Documentation discussions`}
            value={f.discussions}
            disabled={disabled}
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
        {({ f, set, disabled }) => (
          <CheckLine
            id="chat-updates"
            title={<Trans>Show the number of new updates on the chat button</Trans>}
            checked={f.announceUpdates}
            disabled={disabled}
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
        f.allowAnonymous !== base.allowAnonymous ||
        f.askEmail !== base.askEmail ||
        f.platforms.toSorted().join() !== base.platforms.toSorted().join()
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
