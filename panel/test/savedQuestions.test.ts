import assert from "node:assert/strict"
import { test } from "node:test"

import "./browser.ts"

const { customerText, isOff, newQuestion, questionFields, questionUpdate } =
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
  const sources = { article_ids: [], document_ids: [] }
  assert.deepEqual(newQuestion(values, { origin, given: values.question, locale: "en" }), {
    expect: "answer",
    locale: "en",
    run_id: "r1",
    ...sources,
  })
  assert.deepEqual(newQuestion({ ...values, question: "Refunds? " }, { origin, given: values.question }), {
    expect: "answer",
    run_id: "r1",
    question: "Refunds?",
    ...sources,
  })
  assert.deepEqual(newQuestion(values, { origin: { conversationId: "c1" }, given: values.question }), {
    expect: "answer",
    conversation_id: "c1",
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
  assert.equal(customerText(newestFirst), "And now?")
  assert.equal(customerText(newestFirst, "m1"), "How long?")
  assert.equal(customerText(newestFirst, "m9"), undefined)
})

test("an outcome is off when a rule or a member says so", () => {
  const last = (more: object) => ({ last: { as_expected: true, ...more } }) as never
  assert.equal(isOff({} as never), false)
  assert.equal(isOff(last({})), false)
  assert.equal(isOff(last({ as_expected: false })), true)
  assert.equal(isOff(last({ source_as_expected: false })), true)
  assert.equal(isOff(last({ verdict: "wrong" })), true)
})
