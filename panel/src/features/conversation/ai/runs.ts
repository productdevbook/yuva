import type { AiRun, Conversation, Message } from "@/lib/api"

export const RUN_MS = 3 * 60_000

type Said = Pick<Message, "id" | "kind" | "draft" | "direction" | "created_at" | "author">

const after = (a: { created_at: string }, b: { created_at: string }) =>
  Date.parse(a.created_at) > Date.parse(b.created_at)

const byPeople = (m: Said) => m.kind === "message" && !m.draft && m.author.type !== "system"

export function waitingMessage<T extends Said>(shown: T[]) {
  const last = shown.findLast(byPeople)
  return last?.direction === "in" ? last : undefined
}

function covers(run: AiRun | undefined, message: Said) {
  return !!run && (run.message_id === message.id || !after(message, run))
}

export function isOlder(draft: Said | undefined, waiting: Said | undefined) {
  return !!draft && !!waiting && after(waiting, draft)
}

export function runWithoutDraft({
  runs,
  shown,
  waiting,
  draft,
  requested,
}: {
  runs: AiRun[]
  shown: Said[]
  waiting?: Said
  draft?: Said
  requested?: string
}) {
  const run = runs[0]
  if (!run || run.outcome === "answer" || run.outcome === "ask") return undefined
  if (run.id === requested)
    return (draft && after(draft, run)) || shown.some((m) => byPeople(m) && after(m, run)) ? undefined : run
  return waiting && covers(run, waiting) && (!draft || isOlder(draft, waiting)) ? run : undefined
}

export function expectsRun(runs: AiRun[], waiting: Said | undefined, now = Date.now()) {
  return !!waiting && !covers(runs[0], waiting) && now - Date.parse(waiting.created_at) < RUN_MS
}

export function runOf(runs: AiRun[], messageId: string | undefined) {
  return messageId ? runs.find((r) => r.reply_message_id === messageId) : undefined
}

export const isAnswering = (run: AiRun) => run.purpose !== "summary"

export function handover<T extends Said>(ai: Conversation["ai"], items: T[]) {
  if (ai?.state !== "handed_over") return undefined
  const since = Date.parse(ai.since)
  const later = items.filter((m) => !m.draft && Date.parse(m.created_at) >= since)
  if (later.some((m) => byPeople(m) && m.direction === "out" && !m.author.ai)) return undefined
  return { reason: ai.reason, summary: later.findLast((m) => m.kind === "note" && m.author.ai) }
}
