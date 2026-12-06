import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { sourceOf, useSourceText } from "@/components/common/Source"
import { formatDateTime } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { BeforeRows } from "@/features/contact/ContactCard"
import { ContactNotes } from "@/features/contact/ContactNotes"
import { ConversationMedia } from "@/features/contact/ConversationMedia"
import { DeviceInfo } from "@/features/contact/DeviceInfo"
import { useCurrent } from "@/features/conversation/current"
import { Contents } from "@/features/conversation/details/Contents"
import { Links } from "@/features/conversation/details/Links"
import { Section } from "@/features/conversation/details/parts"
import { Person } from "@/features/conversation/details/Person"
import { Settings } from "@/features/conversation/details/Settings"
import type { Dialog } from "@/features/conversation/header/menus"
import { isLetter } from "@/features/conversation/messages/rows"
import { Participants } from "@/features/conversation/Participants"
import { currentRating, RatingMark } from "@/features/conversation/rating"
import { useConversations } from "@/features/inbox/queries"
import type { Message } from "@/lib/api"

function Earlier() {
  const { c } = useCurrent()
  const items = useConversations({ contact_id: c.contact_id }).data?.pages.flatMap((p) => p.items) ?? []
  if (!items.some((o) => o.id !== c.id)) return null
  return (
    <Section title={<Trans>Earlier conversations</Trans>} testId="panel-earlier">
      <BeforeRows items={items} currentId={c.id} limit={8} />
    </Section>
  )
}

function Origin() {
  const { i18n } = useLingui()
  const { c, channel, inbox } = useCurrent()
  const sourceText = useSourceText()
  const source = sourceOf(c, channel)
  const rating = currentRating(c)
  const started = formatDateTime(c.created_at, i18n.locale)
  const parts = [source && sourceText[source], inbox?.mailbox?.addresses[0], started].filter(Boolean).join(" · ")
  return (
    <p className="m-0 text-caption text-muted-foreground" data-testid="conversation-info">
      {parts} {rating && <RatingMark rating={rating.rating} comment={rating.comment} />}
    </p>
  )
}

export function Details({ messages, onDialog }: { messages: Message[]; onDialog: (dialog: Dialog) => void }) {
  const { c, contact, editable, letters } = useCurrent()
  const [media, setMedia] = useState(false)
  return (
    <div className="flex flex-col gap-7 px-5 pt-4 pb-8" data-testid="contact-panel">
      <Person />
      {editable && <Settings />}
      <Links onDialog={onDialog} />
      {letters && <Contents letters={messages.filter(isLetter)} />}
      {c.channel_kind === "email" && editable && (
        <Section title={<Trans>Participants</Trans>}>
          <Participants conversationId={c.id} />
        </Section>
      )}
      <Earlier />
      <Section title={<Trans>Notes</Trans>} testId="panel-notes">
        <ContactNotes contactId={c.contact_id} />
      </Section>
      {contact && (contact.client_info || c.client_info) && (
        <Section title={<Trans>Device</Trans>} testId="device-section">
          <DeviceInfo contact={contact} conversationId={c.id} />
        </Section>
      )}
      <Section
        title={<Trans>Media, links and docs</Trans>}
        action={
          !media && (
            <Button variant="plain" size="bar" onClick={() => setMedia(true)} data-testid="contact-tab-media">
              <Trans>Show</Trans>
            </Button>
          )
        }
      >
        {media && <ConversationMedia conversationId={c.id} />}
      </Section>
      <Origin />
    </div>
  )
}
