import { Link } from "@hamur/adapter-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import type { ConversationListItem } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useContactName } from "@/lib/source"
import { useChannelMap } from "@/lib/workspace"

export function ConversationItem({
  c,
  to,
  children,
}: {
  c: ConversationListItem
  to?: string
  children: (name: string) => React.ReactNode
}) {
  const text = useEnumText()
  const contactName = useContactName()
  const name = contactName(c, useChannelMap().get(c.channel_id ?? ""), c.contact.name, c.contact.email)
  const said = c.feedback?.text || c.last_message?.text || c.subject
  const details = [name, text.statusOf(c.status, c.feedback ? "feedback" : undefined)]
  if (c.feedback?.progress) details.push(text.progress[c.feedback.progress])
  return (
    <Item size="sm" role="listitem" className="relative flex-nowrap px-0">
      <ItemMedia>
        <PersonAvatar name={name} size="sm" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="w-full">
          {to ? (
            <Link to={to} dir="auto" className="truncate after:absolute after:inset-0">
              {said}
            </Link>
          ) : (
            <span dir="auto" className="truncate">
              {said}
            </span>
          )}
        </ItemTitle>
        <ItemDescription className="truncate">{details.join(" · ")}</ItemDescription>
      </ItemContent>
      <ItemActions className="relative z-1">{children(name)}</ItemActions>
    </Item>
  )
}
