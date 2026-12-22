import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Reply } from "@/features/conversation/composer/useReply"
import type { SendRequest } from "@/features/conversation/outbox"
import type { Message } from "@/lib/api"

const { createElement: h, useLayoutEffect } = await import("react")
const { createRoot } = await import("react-dom/client")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider, useSignOut } = await import("@/lib/session")
const { ConversationView } = await import("@/features/conversation/ConversationView")
const { CurrentContext } = await import("@/features/conversation/current")
const { withDraft } = await import("@/features/conversation/composer/fields")
const { takenAt } = await import("@/features/conversation/ai/taken")
const { useReply } = await import("@/features/conversation/composer/useReply")
const { draftKey, readDraft, useDraftRevision, writeDraft } = await import("@/features/conversation/drafts")
const { savedDraftId, takeSavedDraft } = await import("@/features/conversation/ownDraft")
const { draftToSend, hold, restoreDraftOf } = await import("@/features/conversation/outbox")

const ws = "ws_1"
const id = "cv_1"
const place = draftKey("mb_1", id)
const nothingTyped = { body: "", mode: "message" as const, files: [], savedFiles: [], articles: [] }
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

function wrapped(qc: InstanceType<typeof QueryClient>, node: unknown, member = "mb_1") {
  const membership = { member_id: member, role: "owner", workspace: { id: ws, name: "Test" } }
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

async function mounted(own: object[] = [], suggestion: object | undefined = aiDraft, member = "mb_1") {
  const server = { delay: 20, down: false }
  const sent: SendRequest[] = []
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = []
  answerWith(async (request) => {
    const path = new URL(request.url).pathname
    if (request.method === "GET") return new Response("", { status: 403 })
    const body = request.method === "DELETE" || path === "/v1/auth/sign-out" ? undefined : await request.json()
    calls.push({ method: request.method, path, body })
    await Bun.sleep(server.delay)
    if (server.down) return new Response("", { status: 503 })
    return request.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ ...ownDraft, ...body })
  })
  const qc = client(own)
  const seen: { reply?: Reply; signOut?: () => Promise<void> } = {}
  let thread = suggestion
  const current = {
    c: conversation,
    contact,
    channel,
    actions: { chat: false, send: (req: SendRequest) => void sent.push(req) },
    ai: {},
  }
  function Composer() {
    const signOut = useSignOut()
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
      seen.signOut = signOut
    })
    return null
  }
  const Bar = () => h(Composer, { key: useDraftRevision(id) })
  const root = createRoot({
    ...events,
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    ownerDocument: { ...events, nodeType: 9, defaultView: { HTMLIFrameElement: class {} } },
  } as never)
  const render = async () => {
    root.render(wrapped(qc, h(CurrentContext, { value: current as never }, h(Bar)), member))
    await until(() => !!seen.reply)
  }
  await render()
  return {
    calls,
    sent,
    server,
    signOut: () => seen.signOut!(),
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
      takeSavedDraft(draftKey(member, id))
    },
  }
}

async function until(done: () => boolean) {
  for (let waited = 0; !done() && waited < 10_000; waited += 20) await Bun.sleep(20)
}

afterEach(() => {
  writeDraft(place, nothingTyped)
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
      writeDraft(place, { ...left, stored })
      const composer = await mounted(own)
      try {
        await until(() => composer.reply.fields.body === body)
        assert.equal(composer.reply.fields.body, body)
        assert.equal(composer.reply.fields.taken.length, body ? 1 : 0)
      } finally {
        await composer.unmount()
      }
    }
    assert.equal(readDraft(place).body, left.body)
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

test(
  "what is typed after pressing send stays, and only what was on the screen is sent",
  { timeout: 30_000 },
  async () => {
    const composer = await mounted([{ ...ownDraft, body: "Hi Eva," }])
    try {
      await until(() => savedDraftId(place) === "ms_9")
      composer.server.delay = 300
      composer.reply.set({ body: "Hi Eva, it is on its way." })
      await until(() => composer.reply.fields.body === "Hi Eva, it is on its way.")
      const { send } = composer.reply
      send(false)
      send(false)
      await until(() => composer.reply.fields.body === "")
      composer.reply.set({ body: "One more thing." })
      await until(() => composer.sent.length > 0)
      assert.deepEqual(
        composer.sent.map((x) => [x.body, x.draft?.id, x.draft?.fresh]),
        [["Hi Eva, it is on its way.", "ms_9", true]]
      )
      assert.equal(composer.reply.fields.body, "One more thing.")
      assert.equal(readDraft(place).body, "One more thing.")
      await until(() => composer.reply.saveState === "saved")
      assert.deepEqual(
        composer.calls.map((x) => [x.method, x.body?.body]),
        [
          ["PATCH", "Hi Eva, it is on its way."],
          ["POST", "One more thing."],
        ]
      )
      assert.equal(composer.sent.length, 1)
    } finally {
      await composer.unmount()
    }
  }
)

test("a reply that comes back joins what was typed meanwhile", { timeout: 30_000 }, () => {
  const taken = [takenAt("ms_2", "Five days.", 0)]
  writeDraft(place, { ...nothingTyped, body: "One more thing.", taken: [takenAt("ms_5", "thing", 9)] })
  restoreDraftOf(place, { body: "Five days. ", files: [], close: false, taken })
  const { body, taken: marks, mode } = readDraft(place)
  assert.equal(body, "Five days.\n\nOne more thing.")
  assert.deepEqual(
    marks?.flatMap((x) => x.ranges.map(([a, b]) => body.slice(a, b))),
    ["Five days.", "thing"]
  )
  assert.equal(mode, "message")
  writeDraft(place, { ...nothingTyped, body: "Only for us.", mode: "note" })
  restoreDraftOf(place, { body: "Five days.", files: [], close: false })
  assert.equal(readDraft(place).mode, "note")
})

test("a reply with files that could not be saved comes back whole", { timeout: 30_000 }, async () => {
  const file = { id: "at_1", filename: "a.txt", content_type: "text/plain", size: 1 }
  const composer = await mounted([{ ...ownDraft, body: "Hi Eva,", attachments: [file] }])
  try {
    await until(() => savedDraftId(place) === "ms_9" && composer.reply.kept.length === 1)
    composer.server.down = true
    composer.reply.set({ body: "Hi Eva, see the file." })
    await until(() => composer.reply.fields.body === "Hi Eva, see the file.")
    composer.reply.send(false)
    await until(() => composer.reply.fields.body === "")
    await until(() => composer.reply.fields.body !== "")
    assert.equal(composer.reply.fields.body, "Hi Eva, see the file.")
    assert.equal(composer.reply.kept.length, 1)
    assert.equal(savedDraftId(place), "ms_9")
    assert.equal(composer.sent.length, 0)
  } finally {
    await composer.unmount()
  }
})

test("signing out sends and saves what waits, then forgets every draft", { timeout: 30_000 }, async () => {
  const real = globalThis.sessionStorage
  let cleared = 0
  const fake = { getItem: () => null, setItem: nothing, clear: () => cleared++ }
  Object.defineProperty(globalThis, "sessionStorage", { value: fake, configurable: true })
  const composer = await mounted()
  let delivered = 0
  try {
    composer.reply.set({ body: "Private to Ada." })
    await until(() => readDraft(place).body !== "")
    hold("held", async () => {
      await Bun.sleep(100)
      delivered++
    })
    await composer.signOut()
    assert.deepEqual(
      composer.calls.map((x) => [x.path, x.body?.body]),
      [
        [`/v1/conversations/${id}/messages`, "Private to Ada."],
        ["/v1/auth/sign-out", undefined],
      ]
    )
    assert.equal(delivered, 1)
    assert.equal(cleared, 1)
    assert.equal(readDraft(place).body, "")
    assert.equal(savedDraftId(place), undefined)
  } finally {
    await composer.unmount()
    Object.defineProperty(globalThis, "sessionStorage", { value: real, configurable: true })
  }
})

test("another member in the same tab sees nothing of a draft", { timeout: 30_000 }, async () => {
  writeDraft(place, { ...nothingTyped, body: "Private to Ada." })
  const composer = await mounted([], undefined, "mb_2")
  try {
    assert.equal(composer.reply.fields.body, "")
    assert.equal(readDraft(place).body, "Private to Ada.")
  } finally {
    await composer.unmount()
  }
})
