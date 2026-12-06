import { Trans, useLingui } from "@lingui/react/macro"

import { Marker, MarkerContent } from "@/components/ui/marker"
import { useContactPresence } from "@/features/contact/queries"
import { timeOf } from "@/features/conversation/messages/context"
import type { Contact, Conversation, Message } from "@/lib/api"
import { useChannelMap } from "@/lib/workspace"

export type ChatFallback = { to?: string; left: string; reason: "email" | "none" | "held" }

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
  const left = presence.last_seen_at
  const emails = contact.emails.map((e) => e.toLowerCase())
  const replied = inbound.findLast((m) => !!m.email?.from && emails.includes(m.email.from.toLowerCase()))
  const to = replied?.email?.from ?? contact.emails[0]
  if (!to) return { left, reason: "none" }
  const smtp = [...channels.values()].some(
    (ch) => ch.inbox_id === c.inbox_id && ch.kind === "email" && !!ch.email?.smtp
  )
  const suppressed = contact.undeliverable.some((u) => u.email.toLowerCase() === to.toLowerCase())
  return !smtp || suppressed ? { left, reason: "held" } : { to, left, reason: "email" }
}

export function FallbackLine({ name, fallback }: { name: string; fallback: ChatFallback }) {
  const { i18n } = useLingui()
  const time = timeOf(fallback.left, i18n.locale)
  const to = fallback.to ?? ""
  return (
    <Marker role="status">
      <MarkerContent>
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
      </MarkerContent>
    </Marker>
  )
}
