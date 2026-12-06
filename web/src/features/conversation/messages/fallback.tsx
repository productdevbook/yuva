import { Trans, useLingui } from "@lingui/react/macro"

import { useContactPresence } from "@/features/contact/queries"
import { timeOf } from "@/features/conversation/messages/context"
import type { Contact, Conversation, Message } from "@/lib/api"
import { useChannelMap } from "@/lib/workspace"

type ChatFallback = { to?: string; left: string; reason: "email" | "none" | "held" }

export function useChatFallback(
  c: Conversation,
  contact: Contact | undefined,
  chat: boolean,
  inbound: Message[]
): ChatFallback | undefined {
  const presence = useContactPresence(chat ? c.contact_id : undefined).data
  const channels = useChannelMap()
  if (!chat || !contact || !presence || presence.contact_id !== c.contact_id) return undefined
  if (presence.online || !presence.last_seen_at) return undefined
  const emails = contact.emails.map((e) => e.toLowerCase())
  const replied = inbound.findLast((m) => !!m.email?.from && emails.includes(m.email.from.toLowerCase()))
  const address = replied?.email?.from ?? contact.emails[0]
  if (!address) return { left: presence.last_seen_at, reason: "none" }
  const smtp = [...channels.values()].some(
    (ch) => ch.inbox_id === c.inbox_id && ch.kind === "email" && !!ch.email?.smtp
  )
  const suppressed = contact.undeliverable.some((u) => u.email.toLowerCase() === address.toLowerCase())
  if (!smtp || suppressed) return { left: presence.last_seen_at, reason: "held" }
  return { to: address, left: presence.last_seen_at, reason: "email" }
}

export function FallbackLine({ name, fallback }: { name: string; fallback: ChatFallback }) {
  const { i18n } = useLingui()
  const time = timeOf(fallback.left, i18n.locale)
  const to = fallback.to ?? ""
  return (
    <p
      role="status"
      className="m-0 pt-4 text-caption text-muted-foreground"
      data-testid="chat-fallback"
      data-reason={fallback.reason}
    >
      {fallback.reason === "email" ? (
        <Trans>
          {name} left the chat · {time} · replies now go by e-mail to {to}
        </Trans>
      ) : fallback.reason === "none" ? (
        <Trans>
          {name} left the chat · {time} · no e-mail address known, replies wait until they come back
        </Trans>
      ) : (
        <Trans>
          {name} left the chat · {time} · replies wait until they come back
        </Trans>
      )}
    </p>
  )
}
