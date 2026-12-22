import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import type { ConversationListItem } from "@/lib/api"
import type { ConversationFilters } from "@/lib/keys"

import "./browser.ts"

const ws = "ws_1"
const at = "2026-12-01T10:00:00Z"
const after = "2026-12-01T10:05:00Z"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { applyEvent } = await import("@/lib/live")
const { CurrentContext } = await import("@/features/conversation/current")
const { AiBar } = await import("@/features/conversation/ai/AiBar")
const { handover } = await import("@/features/conversation/ai/runs")
const { ConversationRow } = await import("@/features/inbox/ConversationRow")
const { answerModel, answersItself, questionResults } = await import("@/features/settings/ai/changes")
const { measuredCost } = await import("@/features/settings/ai/cost")

async function render(element: React.ReactElement) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { memberships: [membership] }, membership, onSwitch: () => {} },
          element as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/inbox" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

const handed = { state: "handed_over", reason: "asked", since: at } as const
const note = {
  id: "ms_2",
  kind: "note",
  direction: "internal",
  draft: false,
  author: { type: "bot", ai: true },
  body: "Wants a refund.",
  created_at: after,
}
const reply = { ...note, id: "ms_3", kind: "message", direction: "out", author: { type: "member" } }

const bar = (ai: object | undefined, items: object[] = []) =>
  render(h(CurrentContext as never, { value: { c: { id: "cv_1", ai }, actions: {} } }, h(AiBar as never, { items })))

test("while the agent answers, the conversation offers to take over", async () => {
  const html = await bar({ state: "handling", since: at })
  assert.match(html, /The AI agent is answering/)
  assert.match(html, /Take over/)
  assert.equal(await bar(undefined), "")
  assert.equal(await bar({ state: "stopped", since: at }), "")
})

test("after a handover the reason and the summary show until a person replies", async () => {
  const html = await bar(handed, [note])
  assert.match(html, /Handed over to the team/)
  assert.match(html, /The customer asked for a person\./)
  assert.match(html, /Wants a refund\./)
  assert.equal(await bar(handed, [note, reply]), "")
})

test("neither an older note, a draft nor the notice for the customer ends or fills the handover", () => {
  const before = { ...note, created_at: "2026-12-01T09:00:00Z" }
  const notice = { ...reply, author: { type: "system" } }
  const draft = { ...reply, draft: true }
  assert.deepEqual(handover(handed, [before, notice, draft] as never), { reason: "asked", summary: undefined })
})

const c = {
  id: "cv_1",
  number: 7,
  inbox_id: "ib_1",
  inbox_purpose: "support",
  contact_id: "ct_1",
  contact: { id: "ct_1", name: "Alex Morgan" },
  kind: "conversation",
  subject: "Refund",
  status: "open",
  priority: "normal",
  spam: false,
  labels: [],
  fields: {},
  message_count: 1,
  last_activity_at: at,
  updated_at: at,
}

const row = (changes: object) => {
  const pick = { checked: false, selecting: false, onToggle: () => {} }
  const props = { c: { ...c, ...changes }, to: "/inbox/cv_1", waiting: false, current: false, cursor: false, pick }
  return render(h(ConversationRow as never, props))
}

test("a handed-over row tells its reason in both layouts while it waits for the team", async () => {
  const shown = />The customer asked for a person\.</g
  assert.equal((await row({ ai: handed })).match(shown)?.length, 2)
  assert.doesNotMatch(await row({ ai: handed, status: "pending" }), shown)
  assert.equal((await row({ ai: { state: "handling", since: at } })).match(/The AI agent is answering/g)?.length, 2)
})

function listsAfter(changed: object) {
  const qc = new QueryClient()
  const answering = { ...c, ai: { state: "handling", since: at } } as unknown as ConversationListItem
  const filters = { ai_state: ["handling"] } as ConversationFilters
  for (const f of [{}, filters])
    qc.setQueryData(keys.conversations(ws, f), { pages: [{ items: [answering] }], pageParams: [undefined] })
  applyEvent(qc, { ws, memberId: "mb_1" }, { type: "conversation.updated", data: changed as ConversationListItem })
  const items = (f: ConversationFilters) =>
    qc.getQueryData<{ pages: { items: ConversationListItem[] }[] }>(keys.conversations(ws, f))?.pages[0].items
  const result = { all: items({}), answering: items(filters) }
  qc.clear()
  return result
}

test("a conversation leaves the AI agent's view at once when the agent stops", () => {
  const { all, answering } = listsAfter({ ...c, ai: handed, updated_at: after })
  assert.deepEqual(answering, [])
  assert.equal(all?.[0].ai?.state, "handed_over")
  const closed = listsAfter({ ...c, status: "closed", updated_at: after })
  assert.deepEqual(closed.answering, [])
  assert.equal(closed.all?.[0].ai, undefined)
})

test("the languages are those of the model that answers", () => {
  const models = [
    { choice: "economy", id: "small", passed_languages: ["en"], failed_languages: [] },
    { choice: "stronger", id: "large", passed_languages: ["en", "tr"], failed_languages: [] },
  ]
  const ai = (usable: string[]) =>
    ({ connection: { provider: "openai", models: usable }, providers: [{ provider: "openai", models }] }) as never
  assert.equal(answerModel(ai(["economy", "stronger"]), "stronger")?.id, "large")
  assert.equal(answerModel(ai(["economy"]), "stronger")?.id, "small")
})

test("a channel that is automatic only when closed answers by itself", () => {
  assert.equal(answersItself([{ channel_id: "ch_1", mode: "off", closed_mode: "automatic" }], "ch_1"), true)
  assert.equal(answersItself([{ channel_id: "ch_1", mode: "drafts" }], "ch_1"), false)
})

test("a saved question counts as expected only when rule, source and member agree", () => {
  const last = { as_expected: true }
  const questions = [
    { last },
    { last: { ...last, source_as_expected: false } },
    { last: { ...last, verdict: "wrong" } },
    { last: { as_expected: false } },
    {},
  ]
  assert.deepEqual(questionResults(questions as never), { ran: 4, good: 1, waiting: 1 })
})

test("the measured average is told for the same thousand conversations as the range", () => {
  const measured = [{ model: "economy", answers: 64, average_cost_usd: 0.002 }] as const
  assert.deepEqual(measuredCost({ measured: [...measured] }, "economy"), { cost: 6, answers: 64 })
  assert.equal(measuredCost({ measured: [...measured] }, "stronger"), undefined)
  assert.equal(measuredCost({}, "economy"), undefined)
})
