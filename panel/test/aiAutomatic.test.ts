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
const { answerModel, answersItself, channelInput, questionResults } = await import("@/features/settings/ai/changes")
const { Answers, Languages } = await import("@/features/settings/ai/AutomaticDialog")
const { SubmitRow } = await import("@/components/SubmitRow")
const { draftKey, writeDraft } = await import("@/features/conversation/drafts")
const { measuredCost } = await import("@/features/settings/ai/cost")

async function render(element: React.ReactElement, seed?: (qc: InstanceType<typeof QueryClient>) => void) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  })
  seed?.(qc)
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

test("an unsent reply does not hide why the conversation was handed over", async () => {
  const empty = { body: "", mode: "message" as const, files: [], savedFiles: [], articles: [] }
  const place = draftKey("mb_1", c.id)
  writeDraft(place, { ...empty, body: "Hello Alex" })
  try {
    assert.equal((await row({ ai: handed })).match(/>The customer asked for a person\.</g)?.length, 2)
    assert.match(await row({}), /Hello Alex/)
  } finally {
    writeDraft(place, empty)
  }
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

const languages = (seed?: (qc: InstanceType<typeof QueryClient>) => void) =>
  render(h(Languages as never, { agent: { model: "economy" }, others: false, onOthers: () => {} }), seed)

test("the languages can be chosen only once the model that answers is known", async () => {
  const choice = /Answer in other languages too/
  assert.doesNotMatch(await languages(), choice)
  const failed = await languages((qc) =>
    qc
      .getQueryCache()
      .build(qc, { queryKey: keys.ai(ws) })
      .setState({ status: "error", error: new Error("offline"), errorUpdateCount: 1, fetchStatus: "idle" })
  )
  assert.doesNotMatch(failed, choice)
  assert.match(failed, /Try again/)
  assert.match(
    await languages((qc) => qc.setQueryData(keys.ai(ws), { providers: [] })),
    /Connect Claude or OpenAI first/
  )
  const models = [{ choice: "economy", id: "small", passed_languages: ["tr"], failed_languages: [] }]
  const connected = {
    connection: { provider: "openai", models: ["economy"] },
    providers: [{ provider: "openai", models }],
  }
  const known = await languages((qc) => qc.setQueryData(keys.ai(ws), connected))
  assert.match(known, choice)
  assert.match(known, /every automatic channel of this inbox/)
})

const answers = (kind: string, ask_consent: boolean) =>
  render(h(Answers as never, { inbox: { name: "Support" }, agent: { name: "Ada", ask_consent }, kind }))

test("only the dialog of an e-mail channel says which mail is answered", async () => {
  const mail = await answers("email", false)
  assert.match(mail, /only when the sender is proven and the mail is to this address alone/)
  assert.match(mail, /Everything else becomes a draft/)
  assert.match(mail, /at most one automatic mail an hour, and each mail says that an AI wrote it/)
  assert.doesNotMatch(await answers("chat", false), /mail/)
})

test("where customers must agree first the agent is not said to answer mail", async () => {
  const mail = await answers("email", true)
  assert.match(mail, /answers no mail and writes no drafts/)
  assert.doesNotMatch(mail, /asked to agree first|sender is proven/)
  assert.match(await answers("chat", true), /asked to agree first/)
})

test("a form that is saving something it cannot take back cannot be cancelled", async () => {
  const cancel = async (locked: boolean) =>
    /<button[^>]*>(?=Cancel)/.exec(
      await render(h(SubmitRow, { submit: "Turn on", busy: true, locked, onCancel: () => {} }))
    )?.[0]
  assert.match((await cancel(true)) ?? "", / disabled/)
  assert.doesNotMatch((await cancel(false)) ?? "", / disabled=/)
})

test("a channel that is automatic only when closed answers by itself", () => {
  assert.equal(answersItself([{ channel_id: "ch_1", mode: "off", closed_mode: "automatic" }], "ch_1"), true)
  assert.equal(answersItself([{ channel_id: "ch_1", mode: "drafts" }], "ch_1"), false)
})

test("changing one mode of a channel tells the server both modes that were seen", () => {
  const night = [{ channel_id: "ch_1", mode: "drafts", closed_mode: "off" }] as const
  assert.deepEqual(channelInput([...night], "ch_1", { closed_mode: "automatic" }), {
    mode: "drafts",
    closed_mode: "automatic",
    seen: { mode: "drafts", closed_mode: "off" },
  })
  assert.deepEqual(channelInput([], "ch_1", { mode: "automatic" }), {
    mode: "automatic",
    closed_mode: "off",
    seen: { mode: "off", closed_mode: "off" },
  })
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
  const measured = [{ model: "small", answers: 64, average_cost_usd: 0.002 }] as const
  assert.deepEqual(measuredCost({ measured: [...measured] }, "small"), { cost: 6, answers: 64 })
  assert.equal(measuredCost({ measured: [...measured] }, "large"), undefined)
  assert.equal(measuredCost({}, "small"), undefined)
})
