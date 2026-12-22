import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { QuestionInputs } = await import("@/features/settings/ai/QuestionDialog")

const { customerMessage, isOff, newQuestion, questionFields, questionUpdate, sourceMessage } =
  await import("@/features/settings/ai/savedQuestions")

const fields = {
  question: "How long do refunds take?",
  expect: "answer",
  sources: ["article:a1", "document:d1"],
} as const
const said = { kind: "message", direction: "in", draft: false } as const

test("the customer's own text is taken by the server unless somebody edited it", () => {
  const values = { ...fields, sources: [] }
  const origin = { conversationId: "c1", run: { id: "r1", messageId: "m1" } }
  const given = { id: "m1", text: values.question }
  const sources = { article_ids: [], document_ids: [] }
  assert.deepEqual(newQuestion(values, { origin, given, locale: "en" }), {
    expect: "answer",
    locale: "en",
    run_id: "r1",
    ...sources,
  })
  assert.deepEqual(newQuestion({ ...values, question: "Refunds? " }, { origin, given }), {
    expect: "answer",
    run_id: "r1",
    question: "Refunds?",
    ...sources,
  })
  assert.deepEqual(newQuestion(values, { origin: { conversationId: "c1" }, given }), {
    expect: "answer",
    conversation_id: "c1",
    message_id: "m1",
    ...sources,
  })
})

test("a typed question names its sources, and one to hand over names none", () => {
  const values = { ...fields, sources: [...fields.sources] }
  assert.deepEqual(newQuestion(values, {}), {
    expect: "answer",
    question: fields.question,
    article_ids: ["a1"],
    document_ids: ["d1"],
  })
  assert.deepEqual(newQuestion({ ...values, expect: "hand_over" }, {}), {
    expect: "hand_over",
    question: fields.question,
  })
})

test("a change sends only what differs and leaves deleted sources out", () => {
  const saved = {
    question: fields.question,
    expect: "answer",
    expected_sources: [
      { article_id: "a1", title: "Refunds" },
      { article_id: "gone" },
      { document_id: "d1", title: "Prices" },
    ],
  } as never
  const now = questionFields(saved)
  assert.deepEqual(now.sources, ["article:a1", "document:d1"])
  assert.deepEqual(questionUpdate(saved, now), {})
  assert.deepEqual(questionUpdate(saved, { ...now, sources: ["document:d1", "article:a1", "article:a2"] }), {
    article_ids: ["a1", "a2"],
  })
  assert.deepEqual(questionUpdate(saved, { ...now, expect: "hand_over", sources: [] }), { expect: "hand_over" })
})

test("the message a run answered is found, else the customer's last one with a text", () => {
  const newestFirst = [
    { ...said, id: "m4", body: " " },
    { ...said, id: "m3", body: "Removed", redacted_at: "2026-12-01T10:00:00Z" },
    { ...said, id: "m2", body: "And now? " },
    { ...said, id: "x", direction: "out", body: "Five days." },
    { ...said, id: "m1", body: "How long?" },
  ] as never
  assert.deepEqual(customerMessage(newestFirst), { id: "m2", text: "And now?" })
  assert.deepEqual(customerMessage(newestFirst, "m1"), { id: "m1", text: "How long?" })
  assert.equal(customerMessage(newestFirst, "m9"), undefined)
})

test("the message a dialog opened with is never replaced by another one", () => {
  const older = { ...said, id: "m1", body: "How long?" }
  const shown = { ...said, id: "m2", body: "My number is 4711" }
  const newer = { ...said, id: "m3", body: "Hello?" }
  const redacted = { ...shown, body: "", redacted_at: "2026-12-01T10:00:00Z" }
  const pinned = { id: "m2", text: "My number is 4711" }
  assert.deepEqual(sourceMessage([shown, older] as never, undefined, false), { message: pinned, gone: false })
  assert.deepEqual(sourceMessage([newer, shown, older] as never, "m2", false), { message: pinned, gone: false })
  assert.deepEqual(sourceMessage([redacted, older] as never, "m2", true), { message: undefined, gone: true })
  assert.deepEqual(sourceMessage([newer] as never, "m2", true), { message: undefined, gone: false })
  assert.deepEqual(sourceMessage([newer, older] as never, "m2", false), { message: undefined, gone: true })
})

test("nothing can be changed while a question is saved", async () => {
  const ws = "ws_1"
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.aiInbox(ws, "ib_1"), { use_help_center: false })
  qc.setQueryData(keys.helpCenters(ws), [])
  qc.setQueryData(keys.aiDocuments(ws, "ib_1"), [{ id: "d1", title: "Prices", audience: "customers" }])
  const inputs = async (busy: boolean) => {
    const values = { ...fields, sources: ["document:d1"] }
    const form = h(QuestionInputs, { inboxId: "ib_1", masked: false, values, text: "shown", busy, onChange: () => {} })
    const { error, html } = await renderComponent(() =>
      h(
        I18nProvider,
        { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
        h(
          QueryClientProvider,
          { client: qc },
          h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, form)
        )
      )
    )
    assert.equal(error, undefined)
    return {
      text: /<textarea[^>]* readonly/i.test(html),
      choices: html.match(/<[^>]*role="(radio|checkbox)"[^>]*>/g)?.map((x) => x.includes("data-disabled")),
    }
  }
  const [open, saving] = [await inputs(false), await inputs(true)]
  qc.clear()
  assert.deepEqual(open, { text: false, choices: [false, false, false] })
  assert.deepEqual(saving, { text: true, choices: [true, true, true] })
})

test("an outcome is off when a rule or a member says so", () => {
  const last = (more: object) => ({ last: { as_expected: true, ...more } }) as never
  assert.equal(isOff({} as never), false)
  assert.equal(isOff(last({})), false)
  assert.equal(isOff(last({ as_expected: false })), true)
  assert.equal(isOff(last({ source_as_expected: false })), true)
  assert.equal(isOff(last({ verdict: "wrong" })), true)
})
