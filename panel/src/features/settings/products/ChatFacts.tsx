import { useLingui } from "@lingui/react/macro"

import { ColorValue, FactsCard, LongValue, type FactRow } from "@/components/FactsCard"
import { chatForm } from "@/features/settings/products/chatForm"
import type { Channel, ChatLauncherPosition, ChatPreChatField, ChatPreChatTiming, DiscussionMode } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

export function ChatFacts({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const language = useLanguageName()
  const f = chatForm(channel.chat)
  const asks: Record<ChatPreChatField, string> = { off: t`Off`, optional: t`Optional`, required: t`Required` }
  const times: Record<ChatPreChatTiming, string> = {
    before_first_message: t`Before the first message`,
    after_first_message: t`After the first message`,
  }
  const positions: Record<ChatLauncherPosition, string> = { right: t`Bottom right`, left: t`Bottom left` }
  const modes: Record<DiscussionMode, string> = { off: t`Off`, moderated: t`Moderated`, open: t`Open` }
  const yes = (on: boolean) => (on ? t`Yes` : t`No`)
  return (
    <FactsCard
      rows={[
        [t`Website addresses`, <LongValue key="origins">{f.origins}</LongValue>],
        [t`Allow anonymous visitors`, yes(f.allowAnonymous)],
        [t`Ask for name`, asks[f.askName]],
        [t`Ask for e-mail`, asks[f.askEmail]],
        ...(f.askName === "off" && f.askEmail === "off" ? [] : [[t`When to ask`, times[f.askWhen]] as FactRow]),
        [t`Ask for an e-mail address when offline`, yes(f.askEmailOffline)],
        [t`Visitors can e-mail themselves the conversation`, yes(f.transcript)],
        [t`Show a preview of new replies`, yes(f.replyPreview)],
        [t`Play a sound for new replies`, yes(f.replySound)],
        [t`Greeting`, <LongValue key="greeting">{f.greeting}</LongValue>],
        ...Object.entries(f.greetings).map(([lang, text]): FactRow => [
          language(lang),
          <LongValue key={lang}>{text}</LongValue>,
        ]),
        [t`Launcher position`, positions[f.position]],
        ...(f.customColor ? [[t`Launcher color`, <ColorValue key="color" color={f.color} />] as FactRow] : []),
        [t`Documentation discussions`, modes[f.discussions]],
        [t`Show the number of new updates on the chat button`, yes(f.announceUpdates)],
      ]}
    />
  )
}
