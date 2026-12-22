import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import * as React from "react"
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import type { ClientMessage } from "../src/client/api"
import { createYuvaClient, type YuvaClient } from "../src/index"
import { useConversations, useMessages, YuvaProvider } from "../src/react"
import { registryModule } from "./shadcn"

const at = "2026-10-13T10:00:00Z"
const later = "2026-10-13T10:05:00Z"

const message = (id: string, body: string, extra: Partial<ClientMessage> = {}): ClientMessage => ({
  id,
  conversation_id: "c1",
  direction: "in",
  author: { type: "contact" },
  body,
  attachments: [],
  created_at: at,
  ...extra,
})
const secret = message("m1", "My card is 4242")
const reply = message("m2", "On it", { direction: "out", author: { type: "member", name: "Ada" }, created_at: later })
const conversation = {
  id: "c1",
  kind: "conversation",
  subject: "Billing",
  status: "open",
  unread: false,
  can_rate: false,
  created_at: at,
  last_message: { id: "m1", author_type: "contact", text: "My card is 4242", created_at: at },
  last_message_at: at,
}

const redact = { type: "message.redacted", conversation_id: "c1", data: { ...secret, body: "", redacted: true } }
const arrive = { type: "message.created", conversation_id: "c1", data: reply }

function serve(name = "a", inbox: object = {}) {
  const sockets: { onmessage: ((event: { data: string }) => void) | null; readyState: number; close(): void }[] = []
  let frame = 0
  const served = {
    held: new Map<string, () => void>(),
    hold: new Set<string>(),
    routes: [] as string[],
    receive: (message: object) =>
      sockets.at(-1)!.onmessage!({ data: JSON.stringify({ id: ++frame, created_at: at, ...message }) }),
    client: null as unknown as YuvaClient,
  }
  const contact = { id: `p-${name}`, name: "", identified: false }
  const answers: Record<string, unknown> = {
    "POST /client/v1/session": {
      token: "t1",
      expires_at: "2099-01-01T00:00:00Z",
      contact,
      inbox: { id: "i1", name, branding: {}, chat: {}, ...inbox },
    },
    "GET /client/v1/conversations": { items: [conversation] },
    "GET /client/v1/conversations/c1": conversation,
    "GET /client/v1/conversations/c2": { ...conversation, id: "c2" },
    "GET /client/v1/conversations/c1/messages": { items: [secret] },
    "GET /client/v1/conversations/c2/messages": { items: [] },
    "POST /client/v1/conversations/c1/messages": secret,
    "PUT /client/v1/contact": { ...contact, typed_email: `${name}@example.com` },
    "PUT /client/v1/contact/email": { ...contact, typed_email: `${name}@example.com` },
  }
  served.client = createYuvaClient({
    server: "https://yuva.example",
    channel: `pk_${name}`,
    clientInfo: false,
    storage: { getItem: () => null, setItem: () => undefined },
    WebSocket: class {
      onmessage = null
      readyState = 1
      constructor() {
        sockets.push(this)
      }
      close(): void {}
    } as unknown as typeof WebSocket,
    fetch: async (url, init) => {
      const route = `${init.method} ${new URL(url).pathname}`
      served.routes.push(route)
      const body = JSON.stringify(answers[route] ?? {})
      if (served.hold.has(route)) await new Promise<void>((resolve) => served.held.set(route, resolve))
      return new Response(body, { headers: { "content-type": "application/json" } })
    },
  })
  return served
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

describe("an answer on its way does not undo what realtime brought", () => {
  async function during<T>(route: string, run: (client: YuvaClient) => Promise<T>, frames: object[]): Promise<T> {
    const served = serve()
    await served.client.connect()
    served.hold.add(route)
    const answer = run(served.client)
    await settle()
    for (const frame of frames) served.receive(frame)
    served.held.get(route)!()
    return answer
  }
  const list = "GET /client/v1/conversations"
  const messages = `${list}/c1/messages`

  test("messages: a redaction stays and a new message is there, newest first or last", async () => {
    const newestFirst = await during(messages, (client) => client.listMessages("c1", { order: "desc" }), [
      arrive,
      redact,
    ])
    expect(newestFirst.items.map(({ id, body, redacted }) => [id, body, !!redacted])).toEqual([
      ["m2", "On it", false],
      ["m1", "", true],
    ])
    const oldestFirst = await during(messages, (client) => client.listMessages("c1"), [arrive, redact])
    expect(oldestFirst.items.map(({ id }) => id)).toEqual(["m1", "m2"])
    const older = await during(messages, (client) => client.listMessages("c1", { order: "desc", cursor: "x" }), [
      arrive,
      redact,
    ])
    expect(older.items.map(({ id, body }) => [id, body])).toEqual([["m1", ""]])
  })

  test("the AI agent's state follows the frame, and one without it changes nothing", async () => {
    const updated = (more: object) => ({
      type: "conversation.updated",
      conversation_id: "c1",
      data: { id: "c1", status: "open", can_rate: false, updated_at: later, ...more },
    })
    const get = (client: YuvaClient) => client.getConversation("c1")
    expect((await during(`${list}/c1`, get, [updated({ ai_handling: true })])).ai_handling).toBe(true)
    expect((await during(`${list}/c1`, get, [updated({ ai_handling: true }), updated({})])).ai_handling).toBe(true)
    expect((await during(`${list}/c1`, get, [updated({})])).ai_handling).toBeUndefined()
  })

  test("an older frame that is replayed after a redaction does not bring the text back", async () => {
    const created = { type: "message.created", conversation_id: "c1", data: secret }
    const { items } = await during(messages, (client) => client.listMessages("c1"), [created, redact, created])
    expect(items.map(({ body }) => body)).toEqual([""])
  })

  test("the message that was just sent stays redacted", async () => {
    const sent = await during("POST /client/v1/conversations/c1/messages", (client) => client.sendMessage("c1", {}), [
      redact,
    ])
    expect(sent).toMatchObject({ id: "m1", body: "", redacted: true })
  })

  test("conversations: preview, status, unread, new and removed ones", async () => {
    const closed = {
      type: "conversation.updated",
      conversation_id: "c1",
      data: { id: "c1", status: "closed", can_rate: true },
    }
    const one = await during(`${list}/c1`, (client) => client.getConversation("c1"), [redact, closed])
    expect(one).toMatchObject({ status: "closed", can_rate: true, last_message: { text: "", redacted: true } })

    const created = { type: "conversation.created", conversation_id: "c3", data: { ...conversation, id: "c3" } }
    const all = await during(list, (client) => client.listConversations(), [created, arrive])
    expect(all.items.map(({ id, unread, last_message }) => [id, unread, last_message?.text])).toEqual([
      ["c1", true, "On it"],
      ["c3", false, "My card is 4242"],
    ])
    const removed = { type: "conversation.removed", conversation_id: "c1", data: { id: "c1" } }
    expect((await during(list, (client) => client.listConversations(), [removed])).items).toEqual([])
  })
})

describe("in React", () => {
  let root: Root
  let container: HTMLElement

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    document.body.replaceChildren()
  })

  const reloadHeld = (served: ReturnType<typeof serve>, frames: object[]) =>
    act(async () => {
      served.hold.add("GET /client/v1/conversations/c1/messages").add("GET /client/v1/conversations")
      served.hold.add("GET /client/v1/conversations/c1")
      served.receive({ type: "resync_required" })
      await settle(80)
      for (const frame of frames) served.receive(frame)
      served.held.get("GET /client/v1/conversations/c1/messages")!()
      await settle()
      for (const release of served.held.values()) release()
      await settle()
    })

  test("useMessages and useConversations keep a new message and a redaction through a reload", async () => {
    const served = serve()
    await served.client.connect()
    function Thread() {
      const { messages } = useMessages("c1")
      const { conversations } = useConversations()
      const last = conversations[0]?.last_message
      return createElement("p", null, `${messages.map((m) => m.body || "-").join(",")} ${last?.text}`)
    }
    await act(async () => {
      root.render(createElement(YuvaProvider, { client: served.client, connect: false }, createElement(Thread)))
      await settle()
    })
    expect(container.textContent).toBe("My card is 4242 My card is 4242")
    await reloadHeld(served, [redact, arrive])
    expect(container.textContent).toBe("-,On it On it")
  })

  async function hook() {
    const { useYuvaChat } = await registryModule("hooks/use-yuva-chat.tsx")
    const view: { chat?: any } = {}
    function Chat({ client }: { client: YuvaClient }) {
      const chat = useYuvaChat({ client })
      React.useLayoutEffect(() => {
        view.chat = chat
      })
      return null
    }
    const show = (client: YuvaClient) =>
      act(async () => {
        root.render(createElement(Chat, { client }))
        await settle()
      })
    return { view, show }
  }

  test("the shadcn chat hook does too, also when the conversation answers after its messages", async () => {
    const served = serve()
    const { view, show } = await hook()
    await show(served.client)
    await act(async () => view.chat.open("c1"))
    await reloadHeld(served, [arrive])
    expect(view.chat.messages.map((m: { body: string }) => m.body)).toEqual(["My card is 4242", "On it"])

    await act(async () => {
      served.receive({ type: "resync_required" })
      await settle(80)
      served.held.get("GET /client/v1/conversations/c1/messages")!()
      await settle()
      served.receive(redact)
      for (const release of served.held.values()) release()
      await settle()
    })
    expect(view.chat.messages.find((m: { id: string }) => m.id === "m1")).toMatchObject({ body: "", redacted: true })
  })

  test("an answer for the client before does not reach the one shown now", async () => {
    for (const [route, save] of [
      ["PUT /client/v1/contact", (chat: any) => chat.saveDetails({ email: "a@example.com" })],
      ["PUT /client/v1/contact/email", (chat: any) => chat.saveEmail("a@example.com")],
    ] as const) {
      const [a, b] = [serve("a"), serve("b")]
      const { view, show } = await hook()
      await show(a.client)
      a.hold.add(route)
      let saving: Promise<void> | undefined
      await act(async () => {
        saving = save(view.chat)
        await settle()
      })
      await show(b.client)
      expect(view.chat.contact.id).toBe("p-b")
      await act(async () => {
        a.held.get(route)!()
        await saving
      })
      expect(view.chat.contact).toMatchObject({ id: "p-b" })
      expect(view.chat.contact.typed_email).toBeUndefined()
    }
  })

  test("the shadcn chat keeps what is typed per conversation through Back, and drops it with the client", async () => {
    const { YuvaChat } = await registryModule("components/yuva-chat.tsx")
    const pre_chat = { name: "optional", email: "off", timing: "after_first_message" }
    const served = serve("a", { chat: { pre_chat } })
    const show = (client: YuvaClient) =>
      act(async () => {
        root.render(createElement(YuvaChat, { client }))
        await settle(20)
      })
    await show(served.client)
    const field = () => container.querySelector("textarea")!
    const name = () => container.querySelector<HTMLInputElement>('input[autocomplete="name"]')!
    const type = (node: HTMLInputElement | HTMLTextAreaElement, value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value")!.set!.call(node, value)
        node.dispatchEvent(new Event("input", { bubbles: true }))
      })
    const click = (label: string) =>
      act(async () => {
        const buttons = [...container.querySelectorAll<HTMLElement>("button")]
        buttons.find((node) => (node.getAttribute("aria-label") ?? node.textContent)!.includes(label))!.click()
        await settle(20)
      })
    await type(field(), "Half a sentence")
    await type(name(), "Ada")
    await act(async () => {
      const picker = container.querySelector<HTMLInputElement>('input[type="file"]')!
      Object.defineProperty(picker, "files", { value: [new File(["x"], "plan.pdf")], configurable: true })
      picker.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(container.textContent).toContain("plan.pdf")

    await click("Back")
    expect(container.querySelector("textarea")).toBeNull()
    await click("New")
    expect(field().value).toBe("")
    expect(container.textContent).not.toContain("plan.pdf")
    await click("Back")
    await click("Billing")
    expect(field().value).toBe("Half a sentence")
    expect(name().value).toBe("Ada")
    expect(container.textContent).toContain("plan.pdf")

    await show(serve("b", { chat: { pre_chat } }).client)
    await act(async () => settle(20))
    if (!container.querySelector("textarea")) await click("Billing")
    expect(field().value).toBe("")
  })
})
