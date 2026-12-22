import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const ws = "ws_1"
const at = "2026-12-01T10:00:00Z"

const { createElement: h, Suspense } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ConversationView } = await import("@/features/conversation/ConversationView")
const { expectsRun, isOlder, RUN_MS, runOf, runWithoutDraft, waitingMessage } =
  await import("@/features/conversation/ai/runs")
const { EMPTY, patched, withDraft } = await import("@/features/conversation/composer/fields")
const { draftKey, writeDraft } = await import("@/features/conversation/drafts")
const { goneDrafts, takenAt, withoutDrafts } = await import("@/features/conversation/ai/taken")
const { channelModes, drafts } = await import("@/features/settings/ai/changes")

const question = {
  id: "ms_1",
  conversation_id: "cv_1",
  kind: "message",
  direction: "in",
  draft: false,
  author: { type: "contact", contact_id: "ct_1" },
  body: "How long does a refund take?",
  format: "text",
  attachments: [],
  created_at: at,
}
const draft = {
  ...question,
  id: "ms_2",
  direction: "out",
  draft: true,
  author: { type: "bot", ai: true, name: "Ada" },
  body: "Five days.",
  created_at: "2026-12-01T10:00:09Z",
}
const run = {
  id: "run_1",
  conversation_id: "cv_1",
  message_id: "ms_1",
  purpose: "draft",
  outcome: "answer",
  language: "en",
  reply_message_id: "ms_2",
  sources: [{ document_id: "doc_1", title: "Refund rules" }],
  uses_team_content: true,
  draft_edited: false,
  source_withdrawn: true,
  prompt_version: 1,
  created_at: "2026-12-01T10:00:08Z",
}
const failed = { ...run, outcome: "hand_over", reason: "not_in_sources", reply_message_id: undefined, sources: [] }

async function render(messages: object[], runs: object[], ai: object = {}) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const set = (key: string[], data: unknown) => qc.setQueryData(["ws", ws, ...key], data)
  set(["conversation", "cv_1"], {
    id: "cv_1",
    number: 7,
    workspace_id: ws,
    inbox_id: "ib_1",
    inbox_purpose: "support",
    channel_id: "ch_1",
    channel_kind: "chat",
    contact_id: "ct_1",
    kind: "conversation",
    subject: "Refund",
    status: "open",
    priority: "none",
    labels: [],
    fields: {},
    follower_ids: [],
    created_at: at,
    updated_at: at,
    last_message_at: at,
  })
  set(["inboxes"], [{ id: "ib_1", name: "Shop", purpose: "support", branding: {}, business_hours: {} }])
  set(["members"], [])
  set(["messages", "cv_1"], { pages: [{ items: messages.toReversed() }], pageParams: [undefined] })
  set(["ai-inbox", "ib_1"], { inbox_id: "ib_1", set_up: true, channels: [{ channel_id: "ch_1", mode: "drafts" }] })
  set(["ai"], { connection: { provider: "anthropic", state: "ok" }, providers: [], ...ai })
  set(["ai-runs", "cv_1"], runs)
  const noop = () => {}
  const { error, html } = await renderComponent(
    () =>
      h(
        I18nProvider,
        { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
        h(
          QueryClientProvider,
          { client: qc },
          h(
            SessionProvider as never,
            { me: { memberships: [membership] }, membership, onSwitch: noop },
            h(
              Suspense,
              { fallback: null },
              h(ConversationView, { id: "cv_1", active: true, onNext: noop, onReturn: noop, onLeave: noop })
            )
          )
        )
      ),
    { route: "/inbox/cv_1", params: { conversationId: "cv_1" } }
  )
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

test("a pending AI draft shows its sources, its marks and why it was written", async () => {
  const html = await render([question, draft], [run])
  for (const text of [
    "Draft by Ada",
    "Refund rules",
    "Uses team-only content",
    "A source of this draft was withdrawn",
    "Why this answer",
    "Use this reply",
    "Discard",
    "Draft with AI",
  ])
    assert.ok(html.includes(text), text)
  assert.ok(!html.includes("No AI draft"))
})

test("without a draft the reason is one line", async () => {
  const html = await render([question], [failed])
  assert.match(html, /No AI draft: Nothing the agent knows answers this\./)
})

test("a spent budget is told while a customer waits", async () => {
  const html = await render([question], [], { spending: { state: "spent" } })
  assert.match(html, /This month’s budget is spent/)
})

test("a sent message that began as an AI draft can be explained", async () => {
  const sent = { ...draft, draft: false, ai_draft: true, author: { type: "member", member_id: "mb_1" } }
  const html = await render([question, sent], [run])
  assert.match(html, /From an AI draft/)
  assert.match(html, /Why this answer/)
})

const reason = (o: object) => runWithoutDraft({ runs: [failed], shown: [question], waiting: question, ...o } as never)
const later = { ...question, id: "ms_3", created_at: "2026-12-01T11:00:00Z" }
const reply = { ...question, id: "ms_4", direction: "out", author: { type: "member" }, created_at: later.created_at }

test("a reason belongs only to the customer's message that waits", () => {
  assert.equal(reason({})?.id, "run_1")
  assert.equal(reason({ runs: [run] }), undefined)
  assert.equal(reason({ waiting: later }), undefined)
  assert.equal(reason({ waiting: undefined }), undefined)
  assert.equal(waitingMessage([question, reply] as never), undefined)
  assert.equal(waitingMessage([question, draft] as never)?.id, "ms_1")
})

test("a reply written by a rule leaves the customer waiting", () => {
  const byRule = { ...reply, author: { type: "system" }, rule: { name: "Out of office" } }
  assert.equal(waitingMessage([question, byRule] as never)?.id, "ms_1")
})

test("the run a member asked for tells its reason until somebody writes again", () => {
  assert.equal(reason({ waiting: undefined, requested: "run_1" })?.id, "run_1")
  assert.equal(reason({ waiting: undefined, requested: "run_1", shown: [question, reply] }), undefined)
  assert.equal(reason({ requested: "run_1", draft: { ...draft, created_at: at } })?.id, "run_1")
})

test("a draft older than the customer's last message does not hide why the new one failed", () => {
  const second = { ...failed, id: "run_2", message_id: "ms_3", created_at: "2026-12-01T11:00:05Z" }
  assert.equal(reason({ runs: [second, run], waiting: later, draft })?.id, "run_2")
  assert.equal(reason({ runs: [failed], draft }), undefined)
  assert.equal(isOlder(draft as never, later as never), true)
  assert.equal(isOlder(draft as never, question as never), false)
})

test("an old draft is offered with its age and the reason of the failed run", async () => {
  const second = { ...failed, id: "run_2", message_id: "ms_3", reason: "provider", created_at: "2026-12-01T11:00:05Z" }
  const html = await render([question, draft, later], [second, run])
  assert.match(html, /Older than the customer’s last message/)
  assert.match(html, /No AI draft: The provider did not answer/)
})

test("text taken from a draft keeps its marks, and warns once the draft is gone", async () => {
  const kept = {
    body: "Five days.",
    mode: "message",
    files: [],
    articles: [],
    taken: [takenAt("ms_2", "Five days.", 0)],
  }
  writeDraft(draftKey("mb_1", "cv_1"), { ...kept, mode: "message", savedFiles: [] })
  const linked = await render([question, draft], [run])
  assert.match(linked, /Uses team-only content/)
  assert.ok(!linked.includes("The draft this text came from is gone"))
  const gone = await render([question], [{ ...run, reply_message_id: undefined }])
  writeDraft(draftKey("mb_1", "cv_1"), { body: "", mode: "message", files: [], savedFiles: [], articles: [] })
  for (const text of ["The draft this text came from is gone", "Remove its text", "Keep the text"])
    assert.ok(gone.includes(text), text)
})

const first = { id: "ms_2", body: "Your card 4111-2222 is refunded in five days." }
const second = { id: "ms_5", body: "The refund went out today." }
const written = (body: string) => ({ ...EMPTY, mode: "message", body }) as const
const accept = (f: ReturnType<typeof patched>, draft: typeof first) => {
  const { body, taken } = withDraft(f.body, f.taken, draft)
  return patched(f, { body, taken })
}
const type = (f: ReturnType<typeof patched>, from: string, to: string) =>
  patched(f, {
    body: f.body.slice(0, f.body.lastIndexOf(from)) + to + f.body.slice(f.body.lastIndexOf(from) + from.length),
  })
const without = (f: ReturnType<typeof patched>, id = "ms_2") =>
  withoutDrafts(
    f.body,
    f.taken,
    f.taken.filter((x) => x.id === id)
  ).body

test("a draft never replaces what the member wrote", () => {
  const untouched = accept(written(""), first)
  assert.equal(untouched.body, first.body)
  assert.equal(accept(untouched, second).body, second.body)
  assert.equal(accept(type(untouched, "five", "ten"), second).body.split("\n\n").length, 2)
  assert.equal(accept(written("Mine."), second).body, `Mine.\n\n${second.body}`)
})

test("a draft is gone once it is no longer a draft of the thread", () => {
  const sent = { ...draft, id: "ms_5", draft: false }
  const taken = [takenAt("ms_2", first.body, 0), takenAt("ms_5", second.body, 60)]
  assert.deepEqual(goneDrafts(taken, [question, draft, sent] as never), [taken[1]])
  assert.deepEqual(goneDrafts(taken, undefined), [])
})

test("removing the text of a gone draft keeps what the member wrote", () => {
  assert.equal(without(accept(written(""), first)), "")
  const around = patched(accept(written("Hi Eva,"), first), (f) => ({ body: `${f.body}\n\nThe card is safe.` }))
  assert.equal(without(around), "Hi Eva,\n\nThe card is safe.")
  assert.equal(without(type(around, "five", "ten")), "Hi Eva,\n\nten\n\nThe card is safe.")
  assert.equal(
    without(patched(around, (f) => ({ body: `> Quote\n\n${f.body}` }))),
    "> Quote\n\nHi Eva,\n\nThe card is safe."
  )
})

test("the same words written by the member stay when the draft's are replaced", () => {
  const replaced = type(accept(written("No refunds"), { id: "ms_2", body: "No" }), "No", "Yes")
  assert.equal(replaced.body, "No refunds\n\nYes")
  assert.deepEqual(goneDrafts(replaced.taken, []), [])
  assert.equal(without(replaced), "No refunds\n\nYes")
  assert.equal(without(accept(written("No refunds"), { id: "ms_2", body: "No" })), "No refunds")
})

test("removing the text of a gone draft leaves a draft that still exists", () => {
  const two = accept(type(accept(written(""), first), "is refunded", "was refunded"), second)
  const left = without(two)
  assert.ok(left.endsWith(second.body), left)
  assert.ok(!left.includes("4111"), left)
  const rest = withoutDrafts(two.body, two.taken, [two.taken[0]])
  assert.equal(rest.body, left)
  assert.deepEqual(
    rest.taken.flatMap((x) => x.ranges.map(([a, b]) => left.slice(a, b))),
    [second.body]
  )
})

test("an emoji replaced by its neighbour is not cut in half", () => {
  assert.equal(without(type(accept(written("Hi"), { id: "ms_2", body: "ok 😀" }), "😀", "😁")), "Hi\n\n😁")
})

test("a reload keeps the reply and where its draft text stands, and only until it is saved", () => {
  const stored = new Map<string, string>()
  const real = globalThis.sessionStorage
  const fake = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) }
  Object.defineProperty(globalThis, "sessionStorage", { value: fake, configurable: true })
  try {
    const { mode, body, taken } = accept(written("Hi Eva,"), first)
    const d = { mode, body, taken, files: [], savedFiles: [], articles: [] }
    writeDraft("cv_2", d, { mode, body, taken, savedId: "ms_9" })
    assert.deepEqual(JSON.parse(stored.get("reply-drafts")!).cv_2, { mode, body, taken, savedId: "ms_9" })
    writeDraft("cv_2", d)
    assert.deepEqual(JSON.parse(stored.get("reply-drafts")!), {})
  } finally {
    Object.defineProperty(globalThis, "sessionStorage", { value: real, configurable: true })
    writeDraft("cv_2", { mode: "message", body: "", files: [], savedFiles: [], articles: [] })
  }
})

test("runs are asked for only while one can still come", () => {
  const start = Date.parse(at)
  assert.equal(expectsRun([], question as never, start + 1000), true)
  assert.equal(expectsRun([], question as never, start + RUN_MS), false)
  assert.equal(expectsRun([failed] as never, question as never, start + 1000), false)
  assert.equal(expectsRun([], undefined, start), false)
})

test("a run is found by the draft it wrote", () => {
  assert.equal(runOf([failed, run] as never, "ms_2"), run as never)
  assert.equal(runOf([failed] as never, undefined), undefined)
})

test("a channel's closed mode follows its mode until it differs", () => {
  const channels = [
    { channel_id: "a", mode: "drafts" },
    { channel_id: "b", mode: "off", closed_mode: "drafts" },
    { channel_id: "c", mode: "off" },
  ] as never
  assert.deepEqual(channelModes(channels, "a"), { mode: "drafts", closed_mode: "drafts" })
  assert.deepEqual(channelModes(channels, "b"), { mode: "off", closed_mode: "drafts" })
  assert.deepEqual(channelModes(channels, "unset"), { mode: "off", closed_mode: "off" })
  assert.deepEqual(
    ["a", "b", "c", "unset"].map((id) => drafts(channels, id)),
    [true, true, false, false]
  )
})
