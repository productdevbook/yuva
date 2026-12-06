import { useLingui } from "@lingui/react/macro"

import { useCurrent } from "@/features/conversation/current"
import { Contents } from "@/features/conversation/details/Contents"
import { Device } from "@/features/conversation/details/Device"
import { Earlier } from "@/features/conversation/details/Earlier"
import { Fields } from "@/features/conversation/details/Fields"
import { Labels } from "@/features/conversation/details/Labels"
import { Links } from "@/features/conversation/details/Links"
import { Media } from "@/features/conversation/details/Media"
import { Notes } from "@/features/conversation/details/Notes"
import { Participants } from "@/features/conversation/details/Participants"
import { Person } from "@/features/conversation/details/Person"
import { Settings } from "@/features/conversation/details/Settings"
import { Sla } from "@/features/conversation/details/Sla"
import type { Open } from "@/features/conversation/open"
import { currentRating, RatingMark } from "@/features/conversation/rating"
import type { Message } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { sourceOf, useSourceText } from "@/lib/source"

function Origin() {
  const { t, i18n } = useLingui()
  const { c, channel, inbox } = useCurrent()
  const sourceText = useSourceText()
  const source = sourceOf(c, channel)
  const rating = currentRating(c)
  const parts = [
    source && sourceText[source],
    inbox?.mailbox?.addresses[0] ?? inbox?.name,
    formatDateTime(c.created_at, i18n.locale),
    c.imported && t`Imported`,
  ]
  return (
    <p className="text-xs text-muted-foreground">
      {parts.filter(Boolean).join(" · ")} {rating && <RatingMark rating={rating.rating} comment={rating.comment} />}
    </p>
  )
}

export function Details({ messages, onOpen }: { messages: Message[]; onOpen: (open: Open) => void }) {
  const { c, editable, letters } = useCurrent()
  return (
    <>
      <Person />
      <Labels onOpen={onOpen} />
      <Earlier />
      {editable && <Settings onOpen={onOpen} />}
      {editable && <Fields />}
      <Sla />
      <Links />
      {letters && <Contents messages={messages} />}
      {c.channel_kind === "email" && editable && <Participants />}
      <Notes />
      <Device />
      <Media messages={messages} />
      <Origin />
    </>
  )
}
