import type { ClientConversation, ClientMessage, ClientRealtimeMessage } from "./api"

const time = (at: string | undefined): number => (at ? Date.parse(at) : 0)

type MessageFrame = Extract<ClientRealtimeMessage, { data: ClientMessage }>

const isMessage = (frame: ClientRealtimeMessage): frame is MessageFrame =>
  frame.type === "message.created" || frame.type === "message.updated" || frame.type === "message.redacted"

export function freshMessage(message: ClientMessage, frames: ClientRealtimeMessage[]): ClientMessage {
  for (const frame of frames)
    if (isMessage(frame) && frame.data.id === message.id && !message.redacted) message = frame.data
  return message
}

export function freshMessages(
  items: ClientMessage[],
  frames: ClientRealtimeMessage[],
  id: string,
  newest?: "first" | "last"
): ClientMessage[] {
  const known = new Set(items.map((message) => message.id))
  const added = new Map<string, ClientMessage>()
  if (newest)
    for (const frame of frames)
      if (frame.type === "message.created" && frame.data.conversation_id === id && !known.has(frame.data.id))
        added.set(frame.data.id, freshMessage(frame.data, frames))
  const fresh = items.map((message) => freshMessage(message, frames))
  return newest === "first" ? [...[...added.values()].reverse(), ...fresh] : [...fresh, ...added.values()]
}

export function freshConversation(
  conversation: ClientConversation,
  frames: ClientRealtimeMessage[]
): ClientConversation {
  const { id } = conversation
  for (const frame of frames) {
    if (frame.type === "conversation.updated" && frame.data.id === id) {
      const { status, can_rate, rating, feedback_progress } = frame.data
      const { split_at = conversation.split_at, ai_handling = conversation.ai_handling } = frame.data
      conversation = { ...conversation, status, can_rate, rating, split_at, ai_handling }
      if (conversation.feedback) conversation.feedback = { ...conversation.feedback, progress: feedback_progress }
    } else if (frame.type === "read" && frame.data.conversation_id === id) {
      if (time(frame.data.read_at) > time(conversation.last_read_by_member_at))
        conversation = { ...conversation, last_read_by_member_at: frame.data.read_at }
    } else if (isMessage(frame) && frame.data.conversation_id === id) {
      const { data } = frame
      const last = conversation.last_message
      if (frame.type === "message.redacted") {
        if (last?.id === data.id)
          conversation = { ...conversation, last_message: { ...last, text: "", redacted: true } }
      } else if (
        frame.type === "message.created" &&
        time(data.created_at) > time(conversation.last_message_at ?? conversation.created_at)
      ) {
        const text = data.body.replace(/\s+/g, " ").trim()
        conversation = {
          ...conversation,
          last_message: {
            id: data.id,
            author_type: data.author.type,
            text: text.length > 140 ? `${text.slice(0, 137)}...` : text,
            created_at: data.created_at,
            ...(data.redacted ? { redacted: true } : {}),
          },
          last_message_at: data.created_at,
          unread: conversation.unread || data.author.type !== "contact",
        }
      }
    }
  }
  return conversation
}

export function freshConversations(
  items: ClientConversation[],
  frames: ClientRealtimeMessage[],
  first: boolean
): ClientConversation[] {
  const listed = new Map(items.map((conversation) => [conversation.id, conversation]))
  for (const frame of frames) {
    if (frame.type === "conversation.removed") listed.delete(frame.data.id)
    else if (frame.type === "conversation.created" && first && !listed.has(frame.data.id))
      listed.set(frame.data.id, frame.data)
  }
  return [...listed.values()]
    .map((conversation) => freshConversation(conversation, frames))
    .sort((a, b) => time(b.last_message_at ?? b.created_at) - time(a.last_message_at ?? a.created_at))
}
