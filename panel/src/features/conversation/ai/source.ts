import { ApiError, type AiRun, type Message } from "@/lib/api"

export type Source = { id: string; ai: boolean; run?: string }

export const sourceOf = (m: Message): Source => ({ id: m.id, ai: !!m.author.ai })

export const storedSource = (m: Message): Source | undefined =>
  m.ai_draft_id ? { id: m.ai_draft_id, ai: true } : undefined

export const aiDraftOf = (source: Source | undefined) => (source?.ai ? source.id : undefined)

export const isUsed = (error: unknown) => error instanceof ApiError && error.code === "ai_draft_sent"

export const isLost = (error: unknown) => isUsed(error) || (error instanceof ApiError && error.code === "ai_draft_gone")

export function replyFrom(source: Source | undefined, items: Message[] | undefined, runs: AiRun[]) {
  if (!source?.ai) return undefined
  const reply = runs.find((r) => r.id === source.run)?.reply_message_id
  return items?.find((m) => !m.draft && m.ai_draft && (m.id === source.id || m.id === reply))
}
