import assert from "node:assert/strict"
import { test } from "node:test"

import "./browser.ts"

const {
  afterSave,
  agentChanges,
  canRetry,
  changedDocument,
  changedFields,
  changedSince,
  keepMine,
  keepsPages,
  mayConfirm,
  NO_EDIT,
  openText,
  readingCost,
  textUpdate,
  titleOf,
  toldOf,
  toldOfArticle,
  uploadFields,
} = await import("@/features/settings/ai/changes")
const { ApiError } = await import("@/lib/api")

const text = { title: "Refunds", locale: "en", audience: "customers", body: "Five days." }
const agent = {
  name: "AI agent",
  instructions: "",
  model: "economy",
  handover_text: "",
  handover_translations: { tr: "Ekibe ilettim." },
  ask_consent: false,
} as const

test("a new title sends neither the audience nor the body", () => {
  assert.deepEqual(changedFields(text, { ...text, title: "Refunds in Europe" }), { title: "Refunds in Europe" })
  assert.deepEqual(changedFields(text, { ...text }), {})
})

test("an agent's card sends only the fields that differ", () => {
  assert.deepEqual(agentChanges(agent, { ...agent, name: " Ada " }), { name: "Ada" })
  assert.deepEqual(agentChanges(agent, { ...agent, model: "stronger" }), { model: "stronger" })
  assert.deepEqual(agentChanges(agent, { ...agent, handover_text: "One moment." }), { handover_text: "One moment." })
  assert.deepEqual(agentChanges(agent, { ...agent, handover_translations: { TR: "Ekibe ilettim. " } }), {})
  assert.deepEqual(agentChanges(agent, { ...agent, privacy_url: "https://example.com/privacy" }), {
    privacy_url: "https://example.com/privacy",
  })
  assert.deepEqual(agentChanges({ ...agent, privacy_url: "https://example.com" }, { ...agent, privacy_url: "" }), {
    privacy_url: null,
  })
  assert.deepEqual(agentChanges(agent, { ...agent, ask_consent: true }), { ask_consent: true })
})

const empty = { title: "", locale: "en", audience: "", body: "" } as const
const seen = { ...text, audience: "team", version: "v1" } as never
const newer = { ...text, audience: "team", body: "Ten days. Internal.", version: "v2" } as never

test("an edit is saved over the version it started from, not the newest one", () => {
  const edit = { from: seen, draft: { audience: "customers" } } as const
  const open = openText(newer, edit, empty)
  assert.equal(open.theirs, newer)
  assert.equal(open.values.body, "Five days.")
  assert.deepEqual(textUpdate(open.from!, open.values), { audience: "customers", base_version: "v1" })
})

test("a text nobody is editing follows what is stored", () => {
  const open = openText(newer, NO_EDIT, empty)
  assert.equal(open.theirs, undefined)
  assert.equal(open.from, newer)
  assert.equal(open.values.body, "Ten days. Internal.")
})

test("keeping mine shows their other changes and starts from their version", () => {
  const edit = keepMine({ from: seen, draft: { title: "Refunds in Europe" } }, newer)
  const open = openText(newer, edit, empty)
  assert.equal(open.theirs, undefined)
  assert.deepEqual(open.values, { ...text, audience: "team", title: "Refunds in Europe", body: "Ten days. Internal." })
  assert.deepEqual(textUpdate(open.from!, open.values), { title: "Refunds in Europe", base_version: "v2" })
})

test("a refused save brings the document as it is now", () => {
  const refused = { code: "version_conflict", document: newer } as never
  assert.equal(changedDocument(new ApiError(409, refused)), newer)
  assert.equal(changedDocument(new ApiError(409, { code: "conflict" })), undefined)
})

test("what is typed while a save runs stays as an unsaved change", () => {
  const base = { title: "Refunds", locale: "en", audience: "team", body: "Five days." } as const
  const sent = { from: seen, draft: { body: "Six days." } }
  const saved = { ...base, body: "Six days.", version: "v3" } as never
  const typed = afterSave(base, sent, { from: seen, draft: { body: "Six days. Or seven." } }, saved)
  assert.deepEqual(typed, { from: saved, draft: { body: "Six days. Or seven." } })
  assert.deepEqual(afterSave(base, sent, sent, saved).draft, {})
  assert.deepEqual(afterSave(base, sent, NO_EDIT, saved).draft, { body: "Five days." })
  assert.deepEqual(changedSince({ mode: "off", closed_mode: "off" }, { mode: "drafts" }, { mode: "drafts" }), {})
})

test("the list says who may be told of an article and of a PDF nobody checked", () => {
  assert.equal(toldOfArticle({ visibility: "public", ai_use: "default" }), "customers")
  assert.equal(toldOfArticle({ visibility: "internal", ai_use: "default" }), "team")
  assert.equal(toldOfArticle({ visibility: "internal", ai_use: "answers" }), "customers")
  assert.equal(toldOfArticle({ visibility: "public", ai_use: "never" }), "never")
  const pdf = { kind: "pdf", audience: "customers", state: "to_review" }
  assert.equal(toldOf(pdf as never), "checked")
  assert.equal(toldOf({ ...pdf, reviewed_at: "2026-12-22T10:00:00Z" } as never), "customers")
  assert.equal(toldOf({ ...pdf, audience: "team" } as never), "team")
  assert.equal(toldOf({ ...pdf, kind: "docx" } as never), "customers")
})

test("a PDF asks for its cost, and only then", () => {
  const asked = { code: "confirm_cost_mismatch", pages: 12, estimated_cost_usd: 0.024 } as never
  assert.deepEqual(readingCost(new ApiError(409, asked)), { pages: 12, usd: 0.024 })
  assert.equal(readingCost(new ApiError(409, { code: "ai_paused" })), undefined)
  assert.equal(readingCost(undefined), undefined)
})

test("a stopped reading can go on, one with too much text cannot", () => {
  const failed = (error: string) => ({ kind: "pdf", state: "failed", error }) as never
  assert.equal(canRetry(failed("cost_limit")), true)
  assert.equal(canRetry(failed("too_long")), false)
  assert.equal(canRetry({ kind: "pdf", state: "reading" } as never), false)
  assert.equal(keepsPages(failed("cost_limit")), true)
  assert.equal(keepsPages(failed("no_text")), false)
})

test("a file's name becomes its title", () => {
  assert.equal(titleOf("Price_list  2026.v2.pdf"), "Price list 2026.v2")
  assert.equal(titleOf("README"), "README")
})

test("only the version of the text that was on screen can be confirmed", () => {
  const pdf = { kind: "pdf", audience: "customers", state: "to_review", version: "2" }
  assert.equal(mayConfirm(pdf as never, "2"), true)
  assert.equal(mayConfirm(pdf as never, "1"), false)
  assert.equal(mayConfirm({ ...pdf, version: undefined } as never, undefined), false)
  assert.equal(mayConfirm({ ...pdf, reviewed_at: "2026-12-22T10:00:00Z" } as never, "2"), false)
})

test("a replacing file carries the version that was on screen, a new one its title and audience", () => {
  const added = { title: "Prices", audience: "team", locale: "" } as const
  assert.deepEqual(uploadFields({ version: "7" } as never, added, 0.02), {
    base_version: "7",
    confirm_cost_usd: "0.02",
  })
  assert.deepEqual(uploadFields(undefined, added), { title: "Prices", audience: "team" })
})
