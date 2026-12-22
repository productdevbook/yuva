import { ApiError, type Message } from "@/lib/api"

export type Source = { id: string; ai: boolean; at: string }

export const sourceOf = (m: Message): Source => ({ id: m.id, ai: !!m.author.ai, at: m.created_at })

export function storedSource(m: Message, items: Message[] | undefined): Source | undefined {
  const id = m.ai_draft_id
  return id ? { id, ai: true, at: items?.find((x) => x.id === id)?.created_at ?? m.created_at } : undefined
}

export const aiDraftOf = (source: Source | undefined) => (source?.ai ? source.id : undefined)

export const isUsed = (error: unknown) => error instanceof ApiError && error.code === "ai_draft_sent"

export const isLost = (error: unknown) => isUsed(error) || (error instanceof ApiError && error.code === "ai_draft_gone")

export function replyFrom(source: Source | undefined, items: Message[] | undefined) {
  if (!source?.ai) return undefined
  const sent = items?.filter((m) => !m.draft && m.ai_draft) ?? []
  return sent.find((m) => m.id === source.id) ?? sent.find((m) => Date.parse(m.created_at) > Date.parse(source.at))
}
