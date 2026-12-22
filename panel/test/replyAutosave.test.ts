import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Reply } from "@/features/conversation/composer/useReply"
import type { Message } from "@/lib/api"

const { createElement: h, useLayoutEffect } = await import("react")
const { createRoot } = await import("react-dom/client")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ConversationView } = await import("@/features/conversation/ConversationView")
const { CurrentContext } = await import("@/features/conversation/current")
const { withDraft } = await import("@/features/conversation/composer/fields")
const { takenAt } = await import("@/features/conversation/ai/taken")
const { useReply } = await import("@/features/conversation/composer/useReply")
const { readDraft, writeDraft } = await import("@/features/conversation/drafts")
const { takeSavedDraft } = await import("@/features/conversation/ownDraft")
const { draftToSend } = await import("@/features/conversation/outbox")

const ws = "ws_1"
const id = "cv_1"
const at = "2026-12-01T10:00:00Z"
const conversation = {
  id,
  number: 7,
  workspace_id: ws,
  inbox_id: "ib_1",
  inbox_purpose: "support",
  channel_id: "ch_1",
  channel_kind: "email",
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
}
const channel = { id: "ch_1", inbox_id: "ib_1", kind: "email", email: { address: "help@example.com" } }
const contact = { id: "ct_1", name: "Eva", emails: ["eva@example.com"], undeliverable: [] }
const question = {
  id: "ms_1",
  conversation_id: id,
  kind: "message",
  direction: "in",
  draft: false,
  author: { type: "contact", contact_id: "ct_1" },
  body: "How long does a refund take?",
  format: "text",
  attachments: [],
  created_at: at,
}
const aiDraft = {
  ...question,
  id: "ms_2",
  direction: "out",
  draft: true,
  author: { type: "bot", ai: true, name: "Ada" },
  body: "Five days.",
}
const ownDraft = { ...aiDraft, id: "ms_9", author: { type: "member", member_id: "mb_1" }, format: "markdown" }

function client(own: object[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const set = (key: string[], data: unknown) => qc.setQueryData(["ws", ws, ...key], data)
  set(["conversation", id], conversation)
  set(["contact", "ct_1"], contact)
  set(["inboxes"], [{ id: "ib_1", name: "Shop", purpose: "support", branding: {}, business_hours: {} }])
  set(["channels", "ib_1"], [channel])
  set(["members"], [])
  set(["messages", id], { pages: [{ items: [aiDraft, question] }], pageParams: [undefined] })
  set(["drafts", "conversation", id], { items: own.map((draft) => ({ draft })) })
  set(["signatures"], [])
  return qc
}

function wrapped(qc: InstanceType<typeof QueryClient>, node: unknown) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  return h(
    I18nProvider,
    { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
    h(
      QueryClientProvider,
      { client: qc },
      h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, node as never)
    )
  )
}

const nothing = () => {}
const events = { addEventListener: nothing, removeEventListener: nothing }

async function mounted(own: object[] = [], suggestion: object | undefined = aiDraft) {
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = []
  answerWith(async (request) => {
    const path = new URL(request.url).pathname
    if (request.method === "GET") return new Response("", { status: 403 })
    const body = request.method === "DELETE" ? undefined : await request.json()
    calls.push({ method: request.method, path, body })
    await Bun.sleep(20)
    return request.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ ...ownDraft, ...body })
  })
  const qc = client(own)
  const seen: { reply?: Reply } = {}
  let thread = suggestion
  const current = { c: conversation, contact, channel, actions: { chat: false }, ai: {} }
  function Composer() {
    const reply = useReply({
      emailTo: "eva@example.com",
      undeliverable: false,
      letters: [],
      whole: true,
      suggestion: thread as unknown as Message,
      items: (thread ? [question, thread] : [question]) as unknown as Message[],
    })
    useLayoutEffect(() => {
      seen.reply = reply
    })
    return null
  }
  const root = createRoot({
    ...events,
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    ownerDocument: { ...events, nodeType: 9, defaultView: { HTMLIFrameElement: class {} } },
  } as never)
  const render = async () => {
    root.render(wrapped(qc, h(CurrentContext, { value: current as never }, h(Composer))))
    await until(() => !!seen.reply)
  }
  await render()
  return {
    calls,
    get reply() {
      return seen.reply!
    },
    accept: () => {
      const { set, fields } = seen.reply!
      const next = withDraft(fields.body, fields.taken, aiDraft)
      set({ body: next.body, taken: next.taken })
    },
    withdraw: async () => {
      thread = undefined
      await render()
      await until(() => seen.reply!.gone.length > 0)
    },
    unmount: async () => {
      root.unmount()
      await Bun.sleep(50)
      qc.clear()
      takeSavedDraft(id)
    },
  }
}

async function until(done: () => boolean) {
  for (let waited = 0; !done() && waited < 10_000; waited += 20) await Bun.sleep(20)
}

afterEach(() => {
  writeDraft(id, { body: "", mode: "message", files: [], savedFiles: [], articles: [] })
})

test(
  "an accepted AI draft is saved as the member's own draft, and so is every edit of it",
  { timeout: 30_000 },
  async () => {
    const composer = await mounted()
    try {
      composer.accept()
      await until(() => composer.reply.fields.body !== "")
      assert.equal(composer.reply.saveState, "waiting")
      await until(() => composer.reply.saveState === "saved")
      assert.deepEqual(
        composer.calls.map((x) => [x.method, x.path, x.body?.body, x.body?.draft]),
        [["POST", `/v1/conversations/${id}/messages`, "Five days.", true]]
      )
      assert.equal(composer.reply.saveState, "saved")
      composer.reply.set({ body: "Five days. Sorry for the wait." })
      await until(() => composer.reply.saveState !== "saved")
      assert.equal(composer.reply.saveState, "waiting")
      await until(() => composer.reply.saveState === "saved")
      assert.deepEqual(
        composer.calls.slice(1).map((x) => [x.method, x.path, x.body?.body]),
        [["PATCH", "/v1/messages/ms_9", "Five days. Sorry for the wait."]]
      )
      assert.equal(composer.reply.saveState, "saved")
    } finally {
      await composer.unmount()
    }
  }
)

test("an AI draft put under a saved draft is saved with it", { timeout: 30_000 }, async () => {
  const composer = await mounted([{ ...ownDraft, body: "Hi Eva," }])
  try {
    assert.equal(composer.reply.fields.body, "Hi Eva,")
    composer.accept()
    await until(() => composer.calls.length > 0)
    assert.deepEqual(
      composer.calls.map((x) => [x.method, x.path, x.body?.body]),
      [["PATCH", "/v1/messages/ms_9", "Hi Eva,\n\nFive days."]]
    )
  } finally {
    await composer.unmount()
  }
})

test(
  "the text of an AI draft that is gone leaves the saved draft and is not called saved",
  { timeout: 30_000 },
  async () => {
    const composer = await mounted([{ ...ownDraft, body: "Hi Eva,\n\nFive days." }])
    try {
      await composer.withdraw()
      assert.equal(composer.reply.gone.length, 1)
      await until(() => composer.calls.length > 0)
      assert.equal(composer.calls.at(-1)?.body?.body, "Hi Eva,")
      assert.equal(composer.reply.fields.body, "Hi Eva,\n\nFive days.")
      assert.equal(composer.reply.saveState, "idle")
      composer.reply.settleGone(true)
      await until(() => composer.reply.saveState === "saved")
      assert.equal(composer.calls.at(-1)?.body?.body, "Hi Eva,\n\nFive days.")
      assert.equal(composer.reply.saveState, "saved")
    } finally {
      await composer.unmount()
    }
  }
)

test("going back to the saved text while a change is being saved is saved too", { timeout: 30_000 }, async () => {
  const composer = await mounted([{ ...ownDraft, body: "Hi Eva," }])
  try {
    composer.reply.set({ body: "Hi" })
    await until(() => composer.calls.length > 0)
    composer.reply.set({ body: "Hi Eva," })
    await until(() => composer.calls.length > 1 && composer.reply.saveState === "saved")
    assert.deepEqual(
      composer.calls.map((x) => x.body?.body),
      ["Hi", "Hi Eva,"]
    )
    assert.equal(composer.reply.saveState, "saved")
  } finally {
    await composer.unmount()
  }
})

const left = {
  mode: "message" as const,
  body: "Five days. Sorry.",
  files: [],
  savedFiles: [],
  articles: [],
  taken: [takenAt("ms_2", "Five days.", 0)],
  savedId: "ms_9",
}

test(
  "after a reload the saved draft wins over the copy of this browser, unless that was not saved",
  { timeout: 30_000 },
  async () => {
    const cases = [
      { stored: true, own: [{ ...ownDraft, body: "Five days. From the phone." }], body: "Five days. From the phone." },
      { stored: false, own: [{ ...ownDraft, body: "Five days." }], body: left.body },
      { stored: true, own: [], body: "" },
      { stored: false, own: [], body: left.body },
    ]
    for (const { stored, own, body } of cases) {
      writeDraft(id, { ...left, stored })
      const composer = await mounted(own)
      try {
        await until(() => composer.reply.fields.body === body)
        assert.equal(composer.reply.fields.body, body)
        assert.equal(composer.reply.fields.taken.length, body ? 1 : 0)
      } finally {
        await composer.unmount()
      }
    }
    assert.equal(readDraft(id).body, left.body)
  }
)

test("a saved draft with the text of the AI draft does not offer that text again", async () => {
  const render = async (own: object[]) => {
    const view = () =>
      wrapped(
        client(own),
        h(ConversationView, { id, active: true, onNext: nothing, onReturn: nothing, onLeave: nothing })
      )
    const { error, html } = await renderComponent(view, { route: "/inbox/cv_1", params: { conversationId: id } })
    assert.equal(error, undefined)
    return html
  }
  assert.match(await render([]), /Use this reply/)
  const html = await render([{ ...ownDraft, body: "Hi Eva,\n\nFive days." }])
  assert.match(html, /Hi Eva,/)
  assert.ok(!html.includes("Use this reply"))
})

test("a reply without the signature is not sent as the AI draft, which would add it", () => {
  const request = { body: "Five days.", files: [], close: false, suggestion: aiDraft as unknown as Message }
  const draft = { id: "ms_9", fresh: true, kept: [] }
  assert.equal(draftToSend({ ...request, draft }), "ms_2")
  assert.equal(draftToSend({ ...request, draft, signature: false }), "ms_9")
  assert.equal(draftToSend({ ...request, draft: { ...draft, fresh: false }, signature: false }), undefined)
  assert.equal(draftToSend({ ...request, draft, files: [new File(["a"], "a.txt")] }), undefined)
})
