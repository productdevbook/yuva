import type { Conversation, Message } from "@/lib/api"

export function canRetry(m: Message, c: Conversation) {
  return (
    m.delivery?.state === "failed" &&
    m.direction === "out" &&
    !m.draft &&
    !m.redacted_at &&
    !m.email?.auto &&
    m.author.type !== "system" &&
    (m.kind === "forward" || (m.kind === "message" && c.channel_kind === "email"))
  )
}
