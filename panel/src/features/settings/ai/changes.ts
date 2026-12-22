import { isOff } from "@/features/settings/ai/savedQuestions"
import { cleanGreetings } from "@/features/settings/products/greetings"
import {
  ApiError,
  type Ai,
  type AiAudience,
  type AiChannel,
  type AiChannelInput,
  type AiDocument,
  type AiDocumentUpdate,
  type AiInbox,
  type AiInboxUpdate,
  type AiModelChoice,
  type AiQuestion,
  type HelpArticleSummary,
} from "@/lib/api"

export function changedFields<T extends object>(base: T, next: T): Partial<T> {
  const keys = Object.keys(next) as (keyof T)[]
  return Object.fromEntries(
    keys.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(base[k])).map((k) => [k, next[k]])
  ) as Partial<T>
}

export const changedSince = <T extends object>(base: T, sent: Partial<T>, now: Partial<T>) =>
  changedFields<T>({ ...base, ...sent }, { ...base, ...now })

type AgentText = Pick<AiInbox, "name" | "instructions" | "model" | "handover_text" | "handover_translations"> &
  Pick<AiInbox, "privacy_url" | "ask_consent">

const agentInput = (a: AgentText) => ({
  name: a.name.trim(),
  instructions: a.instructions.trim(),
  model: a.model,
  handover_text: a.handover_text.trim(),
  handover_translations: cleanGreetings(a.handover_translations),
  privacy_url: a.privacy_url?.trim() || null,
  ask_consent: a.ask_consent,
})

export const agentChanges = (agent: AgentText, values: AgentText): AiInboxUpdate =>
  changedFields(agentInput(agent), agentInput(values))

export const channelModes = (channels: AiChannel[], channelId: string) => {
  const set = channels.find((c) => c.channel_id === channelId)
  const mode = set?.mode ?? "off"
  return { mode, closed_mode: set?.closed_mode ?? mode }
}

export type ChannelModes = ReturnType<typeof channelModes>

export function channelInput(channels: AiChannel[], channelId: string, change: Partial<ChannelModes>): AiChannelInput {
  const seen = channelModes(channels, channelId)
  return { ...seen, ...change, seen }
}

export const answersItself = (channels: AiChannel[], channelId: string) =>
  Object.values(channelModes(channels, channelId)).includes("automatic")

export function answerModel({ connection, providers }: Pick<Ai, "connection" | "providers">, choice: AiModelChoice) {
  const usable = connection?.models.includes(choice) ? choice : "economy"
  return providers.find((p) => p.provider === connection?.provider)?.models.find((m) => m.choice === usable)
}

export function questionResults(questions: AiQuestion[]) {
  const ran = questions.filter((q) => q.last)
  return { ran: ran.length, good: ran.filter((q) => !isOff(q)).length, waiting: questions.length - ran.length }
}

export const drafts = (channels: AiChannel[], channelId: string) =>
  Object.values(channelModes(channels, channelId)).some((mode) => mode !== "off")

export type TextFields = Pick<AiDocument, "title" | "locale"> & { audience: AiAudience | ""; body: string }

export type TextEdit = { from?: AiDocument; draft: Partial<TextFields> }

export const NO_EDIT: TextEdit = { draft: {} }

const textFields = (d: AiDocument): TextFields => ({
  title: d.title,
  locale: d.locale,
  audience: d.audience,
  body: d.body ?? "",
})

export function openText(saved: AiDocument | undefined, edit: TextEdit, empty: TextFields) {
  const editing = Object.keys(edit.draft).length > 0
  const from = editing ? edit.from : saved
  const base = from ? textFields(from) : empty
  return {
    from,
    base,
    values: { ...base, ...edit.draft },
    theirs: editing && saved && from && saved.version !== from.version ? saved : undefined,
  }
}

export const keepMine = ({ draft }: TextEdit, theirs: AiDocument): TextEdit => {
  const base = textFields(theirs)
  return { from: theirs, draft: changedFields(base, { ...base, ...draft }) }
}

export const afterSave = (base: TextFields, sent: TextEdit, now: TextEdit, saved: AiDocument): TextEdit =>
  keepMine({ draft: changedSince(base, sent.draft, now.draft) }, saved)

export const textUpdate = (from: AiDocument, values: TextFields): AiDocumentUpdate => {
  const { audience, ...changes } = changedFields(textFields(from), values)
  return { ...changes, ...(audience && { audience }), base_version: from.version }
}

export const beingRead = ({ state }: AiDocument) => state === "waiting" || state === "reading"

export const hasText = ({ state }: AiDocument) => state !== "reading" && state !== "failed"

export const unchecked = (d: AiDocument) => d.kind === "pdf" && d.audience === "customers" && !d.reviewed_at

export const mayConfirm = (d: AiDocument, seen: string | undefined) =>
  unchecked(d) && hasText(d) && !!d.version && d.version === seen

export type Told = AiAudience | "checked" | "never"

export const toldOf = (d: AiDocument): Told => (unchecked(d) ? "checked" : d.audience)

export const toldOfArticle = ({ visibility, ai_use }: Pick<HelpArticleSummary, "visibility" | "ai_use">): Told =>
  ai_use === "never" ? "never" : ai_use === "answers" || visibility === "public" ? "customers" : "team"

export type ReadingCost = { pages: number; usd: number }

export const canRetry = ({ state, error }: AiDocument) => state === "failed" && error !== "too_long"

export const keepsPages = ({ kind, error }: AiDocument) => kind === "pdf" && error !== "too_long" && error !== "no_text"

export function readingCost(err: unknown): ReadingCost | undefined {
  if (!(err instanceof ApiError) || err.code !== "confirm_cost_mismatch") return undefined
  const { pages, estimated_cost_usd: usd } = err.body as { pages?: number; estimated_cost_usd?: number }
  return pages !== undefined && usd !== undefined ? { pages, usd } : undefined
}

export const uploadFields = (
  replaced: AiDocument | undefined,
  { locale, ...added }: Omit<TextFields, "body">,
  confirmed?: number
): Record<string, string> => ({
  ...(replaced ? { base_version: replaced.version ?? "" } : { ...added, ...(locale && { locale }) }),
  ...(confirmed !== undefined && { confirm_cost_usd: String(confirmed) }),
})

export const titleOf = (filename: string) =>
  [
    ...filename
      .replace(/\.[^.]*$/, "")
      .replace(/[_\s]+/g, " ")
      .trim(),
  ]
    .slice(0, 200)
    .join("")

export function changedDocument(err: unknown) {
  if (!(err instanceof ApiError) || err.code !== "version_conflict") return undefined
  return (err.body as { document?: AiDocument } | undefined)?.document
}
