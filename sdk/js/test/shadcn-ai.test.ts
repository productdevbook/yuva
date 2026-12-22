import { afterEach, beforeEach, expect, test } from "bun:test"
import { act, createElement, useEffect } from "react"
import { createRoot, type Root } from "react-dom/client"
import type { ClientConversation, ClientInbox } from "../src/client/api"
import { ApiError } from "../src/index"
import { registryModule } from "./shadcn"

const at = "2026-10-13T10:00:00Z"
const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms))
let root: Root
let container: HTMLElement
let chat: any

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

interface Sent {
  body?: string
  client_id?: string
  ask_person?: boolean
  ai_consent?: boolean
}

const open = { id: "c1", kind: "conversation", subject: "Billing", status: "open", unread: false, created_at: at }

async function show(
  ai: ClientInbox["ai"],
  conversation?: Partial<ClientConversation>,
  {
    chat: settings = {},
    ...more
  }: {
    chat?: object
    updateContact?: () => Promise<object>
    sendMessage?: (id: string, input: Sent) => Promise<object>
  } = {}
) {
  const { YuvaChat } = await registryModule("components/yuva-chat.tsx")
  const sent: Sent[] = []
  let receive: (message: unknown) => void = () => undefined
  const stored = (input: Sent) => ({
    id: `m${sent.length}`,
    conversation_id: "c1",
    direction: "in",
    author: { type: "contact" },
    attachments: [],
    body: input.body,
    client_id: input.client_id,
    created_at: at,
  })
  const client = {
    channel: "pk",
    on: (type: string, handler: typeof receive) => {
      if (type === "event") receive = handler
      return () => undefined
    },
    start: async () => ({ inbox: { name: "Support", branding: {}, chat: settings, ai }, contact: { id: "p1" } }),
    connect: async () => undefined,
    disconnect: () => undefined,
    setTyping: async () => undefined,
    listConversations: async () => ({ items: conversation ? [{ ...open, ...conversation }] : [] }),
    getConversation: async () => ({ ...open, ...conversation }),
    listMessages: async () => ({ items: [stored({ body: "Hello" })] }),
    startConversation: async (input: Sent) => {
      sent.push(input)
      return { conversation: open, message: stored(input) }
    },
    sendMessage: async (_: string, input: Sent) => {
      sent.push(input)
      return stored(input)
    },
    ...more,
  }
  await act(async () => {
    root.render(createElement(YuvaChat, { client }))
    await settle()
  })
  return {
    sent,
    receive: (message: object) =>
      act(async () => {
        receive({ conversation_id: "c1", created_at: at, ...message })
        await settle()
      }),
  }
}

const button = (label: string) =>
  [...container.querySelectorAll("button")].find((node) => node.textContent === label) ?? null
const click = (label: string) =>
  act(async () => {
    button(label)!.click()
    await settle()
  })
const send = (text: string) =>
  act(async () => {
    const field = container.querySelector("textarea")!
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, text)
    field.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
    await settle()
  })

test("the shadcn chat asks for the consent and sends the choice with the first message", async () => {
  const { sent } = await show({ name: "Luna", now: true, ask_consent: true, privacy_url: "https://shop.example.com/p" })
  const field = container.querySelector("textarea")!
  const line = document.getElementById(field.getAttribute("aria-describedby")!)!
  expect(line.textContent).toBe("An AI agent answers first. Privacy policy")
  await click("Ask the AI agent")
  expect(button("Ask the AI agent")!.getAttribute("aria-pressed")).toBe("true")
  expect(sent).toEqual([])
  await send("Hello")
  expect(sent[0]).toMatchObject({ body: "Hello", ai_consent: true })
  expect(sent[0]!.ask_person).toBeUndefined()
  expect(button("Ask the AI agent")).toBeNull()
  await send("One more")
  expect(sent[1]!.ai_consent).toBeUndefined()
})

test("the shadcn chat labels the agent and passes the conversation to a person once", async () => {
  const { sent, receive } = await show({ name: "Luna", now: true, ask_consent: false }, { ai_handling: true })
  const author = { type: "bot", ai: true, name: "Luna" }
  await receive({ type: "typing", data: { conversation_id: "c1", typing: true, author } })
  expect(container.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Luna (AI) is typing")
  const data = {
    id: "a1",
    conversation_id: "c1",
    direction: "out",
    author,
    attachments: [],
    body: "Open it.",
    created_at: at,
  }
  await receive({ type: "message.created", data })
  expect(container.querySelector('[role="status"]')).toBeNull()
  expect(container.textContent).toContain("LunaAI")

  await click("Talk to a person")
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ body: "I'd like to talk to a person.", ask_person: true })
  expect(button("Talk to a person")).toBeNull()
  expect(document.activeElement).toBe(container.querySelector("textarea"))
})

test("the shadcn chat shows nothing of the agent on a server without the fields", async () => {
  await show(undefined, {})
  expect(button("Talk to a person")).toBeNull()
  expect(container.querySelector("textarea")!.hasAttribute("aria-describedby")).toBe(false)
  expect(container.textContent).not.toContain("AI")
})

async function hook(ai: ClientInbox["ai"], conversations: string[] = []) {
  const { useYuvaChat } = await registryModule("hooks/use-yuva-chat.tsx")
  const calls: (Sent & { to: string | null; answer: (failure?: Error) => void })[] = []
  let session: (value: unknown) => void = () => undefined
  const conversation = (id: string) => ({ ...open, id, ai_handling: true })
  const request = (to: string | null, input: Sent) =>
    new Promise<object>((resolve, reject) => {
      const id = to ?? `new${calls.length}`
      const message = {
        id: `m${calls.length}`,
        conversation_id: id,
        direction: "in",
        author: { type: "contact" },
        attachments: [],
        body: input.body,
        client_id: input.client_id,
        created_at: at,
      }
      const answer = (failure?: Error) =>
        failure ? reject(failure) : resolve(to ? message : { conversation: conversation(id), message })
      calls.push({ ...input, to, answer })
    })
  const client = {
    channel: "pk",
    on: (type: string, handler: typeof session) => {
      if (type === "session") session = handler
      return () => undefined
    },
    start: async () => ({
      inbox: { name: "Support", branding: {}, chat: {}, ai },
      contact: { id: "p1", identified: true },
    }),
    connect: async () => undefined,
    disconnect: () => undefined,
    listConversations: async () => ({ items: conversations.map(conversation) }),
    getConversation: async (id: string) => conversation(id),
    listMessages: async () => ({ items: [] }),
    startConversation: (input: Sent) => request(null, input),
    sendMessage: (to: string, input: Sent) => request(to, input),
  }
  function Probe() {
    const state = useYuvaChat({ client })
    useEffect(() => {
      chat = state
    })
    return null
  }
  await act(async () => {
    root.render(createElement(Probe))
    await settle()
  })
  const run = (work: () => unknown) =>
    act(async () => {
      work()
      await settle()
    })
  return { calls, run, session: (value: unknown) => run(() => session({ session: value })) }
}

const consent = { name: "Luna", now: true, ask_consent: true }
const bodies = () => chat.messages.map((item: { body: string; status: string }) => [item.body, item.status])

test("a second message waits for the conversation of the first and carries no choice", async () => {
  const { calls, run } = await hook(consent)
  await run(() => chat.chooseAi("agent"))
  await run(() => {
    void chat.send({ body: "One" })
    void chat.send({ body: "Two" })
  })
  expect(calls).toHaveLength(1)
  await run(() => calls[0]!.answer())
  expect(calls).toHaveLength(2)
  expect(calls[0]).toMatchObject({ to: null, body: "One", ai_consent: true })
  expect(calls[1]).toMatchObject({ to: "new0", body: "Two" })
  expect(calls[1]!.ai_consent).toBeUndefined()
  await run(() => calls[1]!.answer())
  expect(chat.activeId).toBe("new0")
  expect(bodies().toSorted()).toEqual([
    ["One", "sent"],
    ["Two", "sent"],
  ])
})

test("a first message that failed keeps its choice, and the one behind it fails with it", async () => {
  const { calls, run } = await hook(consent)
  await run(() => chat.chooseAi("person"))
  await run(() => {
    void chat.send({ body: "One" })
    void chat.send({ body: "Two" })
  })
  await run(() => calls[0]!.answer(new ApiError(500, "internal")))
  expect(calls).toHaveLength(1)
  expect(bodies().toSorted()).toEqual([
    ["One", "error"],
    ["Two", "error"],
  ])
  await run(() => chat.retry(chat.messages.find((item: { body: string }) => item.body === "One").id))
  expect(calls[1]).toMatchObject({ to: null, body: "One", ask_person: true, client_id: calls[0]!.client_id })
})

test("a request that fails after the visitor went to another conversation stays in its own", async () => {
  const { calls, run } = await hook({ ...consent, ask_consent: false }, ["a", "b"])
  await run(() => chat.open("a"))
  await run(() => void chat.askPerson("A person, please"))
  await run(() => chat.open("b"))
  await run(() => calls[0]!.answer(new ApiError(500, "internal")))
  expect(bodies()).toEqual([])
  expect(chat.canAskPerson).toBe(true)
  await run(() => chat.open("a"))
  expect(bodies()).toEqual([["A person, please", "error"]])
  await run(() => void chat.retry(chat.messages[0].id))
  await run(() => chat.open("b"))
  await run(() => calls[1]!.answer())
  expect(calls[1]).toMatchObject({ to: "a", ask_person: true })
  expect(chat.activeId).toBe("b")
  expect(bodies()).toEqual([])
})

test("a conversation made while another one is open does not take its place", async () => {
  const { calls, run } = await hook(consent, ["b"])
  await run(() => void chat.send({ body: "One" }))
  await run(() => chat.open("b"))
  await run(() => calls[0]!.answer())
  expect(chat.activeId).toBe("b")
  expect(bodies()).toEqual([])
  expect(chat.conversations.map((item: { id: string }) => item.id).toSorted()).toEqual(["b", "new0"])
})

test("starting a new conversation clears the choice", async () => {
  const { calls, run } = await hook(consent)
  await run(() => chat.chooseAi("agent"))
  await run(() => chat.open(null))
  expect(chat.aiChoice).toBeNull()
  await run(() => void chat.send({ body: "One" }))
  expect(calls[0]!.ai_consent).toBeUndefined()
})

test("an answer for the visitor before does not land in the chat of the next one", async () => {
  const { calls, run, session } = await hook(consent)
  await run(() => void chat.send({ body: "From Ada" }))
  await session({ inbox: { name: "Support", branding: {}, chat: {}, ai: consent }, contact: { id: "p2" } })
  await run(() => chat.chooseAi("person"))
  await run(() => calls[0]!.answer())
  expect(chat.activeId).toBeNull()
  expect(bodies()).toEqual([])
  expect(chat.conversations).toEqual([])
  expect(chat.aiChoice).toBe("person")
})

test("the choice cannot change while the details of the first message are saved", async () => {
  const saved = Promise.withResolvers<object>()
  const { sent } = await show(consent, undefined, {
    chat: { pre_chat: { name: "required", email: "off", timing: "before_first_message" } },
    updateContact: () => saved.promise,
  })
  await click("Ask the AI agent")
  await act(async () => {
    const name = container.querySelector("input:not([type=file])")!
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(name), "value")!.set!.call(name, "Ada")
    name.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
  })
  await send("Hello")
  expect(sent).toEqual([])
  expect(button("Talk to a person")).toHaveProperty("disabled", true)
  await act(async () => {
    saved.resolve({ id: "p1", name: "Ada" })
    await settle()
  })
  expect(sent[0]).toMatchObject({ body: "Hello", ai_consent: true })
})

test("every message that failed in the shadcn chat shows its own state and keeps its place", async () => {
  const posts: Sent[] = []
  let offline = true
  await show(
    undefined,
    {},
    {
      sendMessage: async (_, input) => {
        posts.push(input)
        if (offline) throw new ApiError(0, "network")
        return {
          id: `s${posts.length}`,
          conversation_id: "c1",
          direction: "in",
          author: { type: "contact" },
          attachments: [],
          body: input.body,
          client_id: input.client_id,
          created_at: new Date(Date.now() + 60_000).toISOString(),
        }
      },
    }
  )
  const texts = () => container.textContent!.match(/lost [AB]|Not sent|Try again/g)
  await send("lost A")
  await send("lost B")
  expect(texts()).toEqual(["lost A", "Not sent", "Try again", "lost B", "Not sent", "Try again"])
  await click("Try again")
  expect(posts[2]!.body).toBe("lost A")
  expect(texts()).toEqual(["lost A", "Not sent", "Try again", "lost B", "Not sent", "Try again"])
  offline = false
  await click("Try again")
  expect(texts()).toEqual(["lost A", "lost B", "Not sent", "Try again"])
  await click("Try again")
  expect(texts()).toEqual(["lost A", "lost B"])
  expect(posts.map((post) => post.body)).toEqual(["lost A", "lost B", "lost A", "lost A", "lost B"])
  expect(posts[3]!.client_id).toBe(posts[0]!.client_id)
  expect(posts[4]!.client_id).toBe(posts[1]!.client_id)
})
