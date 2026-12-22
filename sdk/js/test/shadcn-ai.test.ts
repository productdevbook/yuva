import { afterEach, beforeEach, expect, test } from "bun:test"
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import type { ClientConversation, ClientInbox } from "../src/client/api"
import { registryModule } from "./shadcn"

const at = "2026-10-13T10:00:00Z"
const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms))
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

interface Sent {
  body?: string
  client_id?: string
  ask_person?: boolean
  ai_consent?: boolean
}

const open = { id: "c1", kind: "conversation", subject: "Billing", status: "open", unread: false, created_at: at }

async function show(ai: ClientInbox["ai"], conversation?: Partial<ClientConversation>) {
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
    start: async () => ({ inbox: { name: "Support", branding: {}, chat: {}, ai }, contact: { id: "p1" } }),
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
