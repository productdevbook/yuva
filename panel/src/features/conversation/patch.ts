import { withRequiredFields } from "@/features/fields/required"
import { api, unwrap, type Conversation, type ConversationUpdate } from "@/lib/api"

export function patchConversation(id: string, body: ConversationUpdate) {
  const send = () =>
    unwrap(api.PATCH("/v1/conversations/{conversationId}", { params: { path: { conversationId: id } }, body }))
  return body.status === "closed" ? withRequiredFields(id, send) : send()
}

export function revertOf(c: Conversation): ConversationUpdate {
  if (c.status === "snoozed" && c.snooze_until && new Date(c.snooze_until) > new Date()) {
    return { status: "snoozed", snooze_until: c.snooze_until }
  }
  return { status: c.status }
}
