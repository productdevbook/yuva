import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import type { AiReport, ConversationListItem } from "@/lib/api"
import type { ConversationFilters } from "@/lib/keys"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { applyEvent } = await import("@/lib/live")
const { fromViewFilters, toViewFilters } = await import("@/features/inbox/views/filters")
const { AiReport: Page } = await import("@/features/reports/ai/AiReport")
const { aiReportCsv, askedIn, costDays, didNothing } = await import("@/features/reports/ai/data")
const { articleLink, newTextLink } = await import("@/features/reports/ai/links")

const ws = "ws_1"
const inboxId = "0190d0a6-0000-7000-8000-000000000001"
const at = "2026-12-01T10:00:00Z"
const range = { from: "2026-12-01", to: "2026-12-05" }

const report: AiReport = {
  ...range,
  timezone: "Europe/Istanbul",
  conversations_answered: 41,
  closed_without_person: 17,
  handed_over: 9,
  handover_reasons: [
    { reason: "not_in_sources", count: 6 },
    { reason: "asked", count: 3 },
  ],
  drafts: { sent_unchanged: 5, sent_edited: 4, discarded: 2 },
  ratings: { ai: { good: 3, bad: 1 }, team: { good: 8, bad: 2 } },
  marked_wrong: 1,
}

const cost = {
  total_usd: 1.25,
  days: [{ day: "2026-12-02", cost_usd: 1.25 }],
  inboxes: [{ inbox_id: inboxId, cost_usd: 1.2 }, { cost_usd: 0.05 }],
  purposes: [{ purpose: "answer" as const, cost_usd: 1.25 }],
}

const nothing: AiReport = {
  ...report,
  conversations_answered: 0,
  closed_without_person: 0,
  handed_over: 0,
  handover_reasons: [],
  drafts: { sent_unchanged: 0, sent_edited: 0, discarded: 0 },
  ratings: { ai: { good: 0, bad: 0 }, team: { good: 8, bad: 2 } },
  marked_wrong: 0,
}

const question = {
  id: "cv_1",
  inbox_id: inboxId,
  subject: "Can I pay by invoice?",
  contact: { name: "Ada" },
  ai: { state: "handed_over", reason: "not_in_sources", since: at },
  labels: [],
  status: "open",
  spam: false,
  updated_at: at,
  last_activity_at: at,
}

const unanswered: ConversationFilters = { ai_reason: ["not_in_sources"] }

function fail(qc: InstanceType<typeof QueryClient>, queryKey: readonly unknown[]) {
  qc.removeQueries({ queryKey, exact: true })
  const query = qc.getQueryCache().build(qc, { queryKey })
  query.setState({ status: "error", error: new Error("offline"), fetchStatus: "idle" })
}

async function page(
  data: AiReport,
  {
    role = "owner",
    items = [] as object[],
    center = true,
    next = undefined as string | undefined,
    failed = "",
    said = [] as object[],
  } = {}
) {
  const membership = { member_id: "mb_1", role, workspace: { id: ws, name: "Test", timezone: report.timezone } }
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  })
  qc.setQueryData(keys.inboxes(ws), [{ id: inboxId, name: "Kite", purpose: "support" }])
  qc.setQueryData(keys.helpCenters(ws), center ? [{ id: "hc_1", inbox_id: inboxId }] : [])
  qc.setQueryData(keys.conversations(ws, unanswered), {
    pages: [{ items, next_cursor: next }],
    pageParams: [undefined],
  })
  if (said.length) qc.setQueryData(keys.messages(ws, "cv_1"), { pages: [{ items: said }], pageParams: [undefined] })
  if (failed === "list") fail(qc, keys.conversations(ws, unanswered))
  if (failed === "centers") fail(qc, keys.helpCenters(ws))
  qc.setQueryData(
    [...keys.stats(ws), "ai-report", role !== "agent", { ...range, timezone: report.timezone, inbox_id: undefined }],
    data
  )
  const period = { range, product: "", valid: true, query: { ...range, granularity: "day" } }
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { person: {}, memberships: [membership] }, membership, onSwitch: () => {} },
          h(Page, { period } as never)
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/reports/ai" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

test("the report names what was closed without a person and never calls it resolved", async () => {
  const html = await page(report)
  assert.match(html, /Conversations the AI agent answered/)
  assert.match(html, /Closed without a person/)
  assert.doesNotMatch(html, /resolved/i)
  assert.match(html, /Nothing the agent knows answers this\./)
})

test("the cost is shown only when the API sends it", async () => {
  assert.doesNotMatch(await page(report, { role: "agent" }), /Cost by/)
  const html = await page({ ...report, cost })
  for (const title of ["Cost by day", "Cost by inbox", "Cost by purpose"]) assert.ok(html.includes(title), title)
  assert.match(html, /Tests of the key/)
})

test("a cost that was read before the member became an agent is not shown", async () => {
  const html = await page({ ...report, cost }, { role: "agent" })
  assert.match(html, /Closed without a person/)
  assert.doesNotMatch(html, /Cost by|Tests of the key/)
})

test("a list or a help center lookup that failed says so and can be tried again", async () => {
  for (const data of [report, nothing]) {
    const html = await page(data, { failed: "list" })
    assert.match(html, /Questions without an answer/)
    assert.match(html, /Try again/)
  }
  const html = await page(report, { role: "agent", items: [question], failed: "centers" })
  assert.match(html, /Can I pay by invoice\?/)
  assert.match(html, /Try again/)
  assert.doesNotMatch(await page(report, { items: [question] }), /Try again/)
})

test("the questions after the first page can be loaded", async () => {
  assert.match(await page(report, { items: [question], next: "c2" }), /Load more/)
  assert.match(await page(nothing, { next: "c2" }), /Load more/)
  assert.doesNotMatch(await page(report, { items: [question] }), /Load more/)
})

test("a period in which the agent did nothing says so, and the team's ratings do not hide it", async () => {
  assert.equal(didNothing(nothing), true)
  assert.equal(didNothing({ ...nothing, handed_over: 1 }), false)
  assert.equal(didNothing({ ...nothing, cost }), false)
  const html = await page(nothing)
  assert.match(html, /The AI agent did nothing in this period/)
  assert.doesNotMatch(html, /Questions without an answer/)
  assert.match(await page(nothing, { items: [question] }), /Can I pay by invoice\?/)
})

test("each question without an answer offers to write it, where the member may", async () => {
  const write = /Write the missing answer/
  assert.match(await page(report, { items: [question] }), write)
  assert.match(await page(report, { items: [question], center: false }), write)
  assert.match(await page(report, { items: [question], role: "agent" }), write)
  assert.doesNotMatch(await page(report, { items: [question], role: "agent", center: false }), write)
})

test("a chat is named by what the customer asked last before the handover, a mail by its subject", async () => {
  const say = (created_at: string, direction: string, body: string) => {
    return { id: created_at, kind: "message", draft: false, direction, body, created_at }
  }
  const said = [
    say("2026-12-01T10:02:00Z", "in", "Hello? Anybody?"),
    say(at, "out", "I've passed this to the team."),
    say("2026-12-01T09:59:00Z", "in", "Can I pay\n by invoice?"),
    say("2026-12-01T09:58:00Z", "in", "Hi"),
  ]
  const last = { author_type: "bot", text: "I've passed this to the team.", created_at: at }
  const chat = { ...question, subject: "", last_message: last }
  const asked = (c: object, messages: object[]) => askedIn(c as ConversationListItem, messages as never)
  assert.equal(asked(chat, said), "Can I pay by invoice?")
  assert.equal(asked({ ...chat, subject: "Invoice" }, said), "Invoice")
  assert.equal(asked(chat, []), "")
  const long = asked(chat, [say("2026-12-01T09:59:00Z", "in", "word ".repeat(60))])
  assert.match(long, /^(word )+word…$/)
  assert.ok(long.length <= 121)
  const html = await page(report, { items: [chat], said })
  assert.match(html, /Can I pay by invoice\?/)
  assert.doesNotMatch(html, /passed this to the team/)
})

test("the subject goes along to the article and the text, cut to what a title takes", () => {
  assert.equal(articleLink("hc_1", "A & B?"), "/knowledge/hc_1?new=article&title=A+%26+B%3F")
  assert.equal(newTextLink("in_1", ""), "/settings/ai/in_1/texts/new")
  const title = new URLSearchParams(newTextLink("in_1", "😀".repeat(201)).split("?")[1]).get("title")
  assert.equal([...(title ?? "")].length, 200)
})

test("every day of the period has a cost, up to today", () => {
  const days = costDays({ ...report, cost }, "2026-12-03")
  assert.deepEqual(days, [
    { at: "2026-12-01", cost: 0 },
    { at: "2026-12-02", cost: 1.25 },
    { at: "2026-12-03", cost: 0 },
  ])
})

test("the CSV has every figure, defuses formulas and leaves out a cost that was not sent", () => {
  const csv = aiReportCsv({ ...report, cost }, () => '=Kite "A"')
  const lines = csv.trimEnd().split("\r\n")
  assert.equal(lines[0], '"figure","key","name","value"')
  assert.ok(lines.includes('"handed_over_by_reason","not_in_sources","","6"'))
  assert.ok(lines.includes('"cost_usd_by_utc_day","2026-12-02","","1.25"'))
  assert.ok(lines.includes(`"cost_usd_by_inbox","${inboxId}","'=Kite ""A""","1.2"`))
  assert.ok(lines.includes('"cost_usd_by_inbox","","","0.05"'))
  assert.doesNotMatch(
    aiReportCsv(report, () => ""),
    /cost/
  )
})

test("a saved view keeps the AI state and the handover reasons", () => {
  const filters: ConversationFilters = { ai_state: ["handling"], ai_reason: ["not_in_sources", "asked"] }
  const saved = toViewFilters(filters)
  assert.deepEqual(saved, { ai_state: "handling", ai_reason: "not_in_sources,asked" })
  assert.deepEqual(fromViewFilters(saved as Record<string, string>), filters)
})

test("a conversation leaves the questions without an answer when it is closed", () => {
  const left = (changed: object) => {
    const qc = new QueryClient()
    const key = keys.conversations(ws, unanswered)
    qc.setQueryData(key, { pages: [{ items: [question] }], pageParams: [undefined] })
    const data = { ...question, updated_at: "2026-12-01T10:05:00Z", ...changed } as unknown as ConversationListItem
    applyEvent(qc, { ws, memberId: "mb_1" }, { type: "conversation.updated", data })
    const items = qc.getQueryData<{ pages: { items: object[] }[] }>(key)?.pages[0].items.length
    qc.clear()
    return items
  }
  assert.equal(left({}), 1)
  assert.equal(left({ status: "closed", ai: undefined }), 0)
  assert.equal(left({ ai: { ...question.ai, reason: "asked" } }), 0)
})
