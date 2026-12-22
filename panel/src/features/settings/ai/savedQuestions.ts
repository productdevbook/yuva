import type { AiQuestion, AiQuestionCreate, AiQuestionExpect, AiQuestionUpdate, AiRunSource, Message } from "@/lib/api"

export const QUESTION_MAX = 2_000
export const SOURCES_MAX = 20

export type Origin = { conversationId: string; run?: { id: string; messageId: string } }

export type QuestionFields = { question: string; expect: AiQuestionExpect; sources: string[] }

export const sourceKey = (s: AiRunSource) => (s.document_id ? `document:${s.document_id}` : `article:${s.article_id}`)

export const isArticle = (key: string) => key.startsWith("article:")

const idsOf = (keys: string[], kind: string) =>
  keys.filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1))

const available = (q: AiQuestion) => q.expected_sources.filter((s) => s.title).map(sourceKey)

export const questionFields = (q: AiQuestion): QuestionFields => ({
  question: q.question,
  expect: q.expect,
  sources: available(q),
})

export function newQuestion(
  { question, expect, sources }: QuestionFields,
  { origin, given, locale }: { origin?: Origin; given?: string; locale?: string }
): AiQuestionCreate {
  return {
    expect,
    ...(locale && { locale }),
    ...(origin && (origin.run ? { run_id: origin.run.id } : { conversation_id: origin.conversationId })),
    ...((!origin || question !== given) && { question: question.trim() }),
    ...(expect === "answer" && { article_ids: idsOf(sources, "article"), document_ids: idsOf(sources, "document") }),
  }
}

export function questionUpdate(q: AiQuestion, { question, expect, sources }: QuestionFields): AiQuestionUpdate {
  const had = available(q)
  const changed = (kind: string) => idsOf(had, kind).toSorted().join() !== idsOf(sources, kind).toSorted().join()
  return {
    ...(question.trim() !== q.question && { question: question.trim() }),
    ...(expect !== q.expect && { expect }),
    ...(expect === "answer" && changed("article") && { article_ids: idsOf(sources, "article") }),
    ...(expect === "answer" && changed("document") && { document_ids: idsOf(sources, "document") }),
  }
}

type Said = Pick<Message, "id" | "kind" | "direction" | "draft" | "body" | "redacted_at">

export function customerText(newestFirst: Said[], messageId?: string) {
  const found = newestFirst.find(
    (m) =>
      m.kind === "message" &&
      m.direction === "in" &&
      !m.draft &&
      !m.redacted_at &&
      !!m.body.trim() &&
      (!messageId || m.id === messageId)
  )
  return found && [...found.body.trim()].slice(0, QUESTION_MAX).join("")
}

export const isOff = ({ last }: AiQuestion) =>
  !!last && (!last.as_expected || last.source_as_expected === false || last.verdict === "wrong")
