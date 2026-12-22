import type { Conversation, Inbox, Message } from "@/lib/api"

export function canSplit(c: Conversation, inbox: Inbox | undefined, memberId: string) {
  return c.kind !== "feedback" && !c.spam && !c.trashed_at && (inbox?.owner_member_id ?? memberId) === memberId
}

export function canStartSplit(m: Message) {
  return m.kind === "message" && m.author.type === "contact" && !m.draft && !m.redacted_at
}
