import { afterEach, beforeEach, expect, test } from "bun:test"
import { act, createElement, createRef } from "react"
import { createRoot, type Root } from "react-dom/client"
import { YuvaChat, type YuvaChatHandle, type YuvaChatProps } from "../src/react"
import { identity, pause, serveChat } from "./chat-server"

const realFetch = globalThis.fetch
const realSocket = globalThis.WebSocket
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async () => new Response(null, { status: 503 })) as unknown as typeof fetch
  const container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  globalThis.fetch = realFetch
  globalThis.WebSocket = realSocket
  localStorage.clear()
  sessionStorage.clear()
})

const text = (chat: YuvaChatHandle) => chat.element!.shadowRoot!.querySelector(".panel")!.textContent
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 100 && !condition(); i++) await act(() => pause(10))
}

async function render(props: Partial<YuvaChatProps>, ref = createRef<YuvaChatHandle>(), key = "a") {
  await act(async () => {
    root.render(createElement(YuvaChat, { channel: "pk_react", server: "http://yuva.test", ...props, ref, key }))
    await pause(20)
  })
  return ref.current!
}

test("<YuvaChat> passes the launcher and opens, composes and closes through its ref", async () => {
  const events: unknown[] = []
  const props: Partial<YuvaChatProps> = {
    launcher: "hidden",
    onOpen: () => events.push("open"),
    onClose: () => events.push("close"),
    onUnread: ({ count }) => events.push(["unread", count]),
    onConversationStarted: ({ conversationId }) => events.push(["started", conversationId]),
    onMessageSent: ({ conversationId }) => events.push(["sent", conversationId]),
  }
  const chat = await render(props)
  await act(() => chat.open())
  const element = chat.element!
  expect(element.getAttribute("launcher")).toBe("hidden")
  expect(element.shadowRoot!.querySelector(".launcher")).toBeNull()
  expect(element.isOpen).toBe(true)
  await act(() => chat.close())
  expect(element.isOpen).toBe(false)
  await act(() => chat.compose({ text: "Hello" }))
  expect(element.isOpen).toBe(true)
  expect(events.filter((event) => typeof event === "string")).toEqual(["open", "close", "open"])

  element.dispatchEvent(new CustomEvent("yuva-unread", { detail: { count: 2 } }))
  element.dispatchEvent(new CustomEvent("yuva-conversation-started", { detail: { conversationId: "c1" } }))
  element.dispatchEvent(new CustomEvent("yuva-message-sent", { detail: { conversationId: "c1" } }))
  expect(events.slice(-3)).toEqual([
    ["unread", 2],
    ["started", "c1"],
    ["sent", "c1"],
  ])
})

test("<YuvaChat> passes the theme and its changes", async () => {
  const chat = await render({ theme: "dark" })
  expect(chat.element!.getAttribute("theme")).toBe("dark")
  await render({ theme: "light" })
  expect(chat.element!.getAttribute("theme")).toBe("light")
  await render({})
  expect(chat.element!.hasAttribute("theme")).toBe(false)
})

test("<YuvaChat> mounted again starts with its channel", async () => {
  await render({})
  const requested: string[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requested.push(new URL(String(input)).pathname)
    return new Response(null, { status: 503 })
  }) as typeof fetch
  const chat = await render({ layout: "embedded" }, undefined, "b")
  await until(() => requested.length > 0)
  expect(requested).toContain("/client/v1/channels/pk_react")
  expect(chat.element!.shadowRoot!.querySelector(".panel")!.textContent).not.toBe("")
})

test("<YuvaChat> starts the chat when its channel arrives after it is drawn", async () => {
  const requests = serveChat()
  const chat = await render({ layout: "embedded", channel: undefined })
  await until(() => text(chat)!.includes("Chat is not available right now."))
  expect(text(chat)).toContain("Chat is not available right now.")
  await render({ layout: "embedded" })
  await until(() => text(chat)!.includes("Send us a message"))
  expect(text(chat)).toContain("Send us a message")
  expect(text(chat)).not.toContain("Chat is not available right now.")
  expect(requests).toContain("GET /client/v1/channels/pk_react")
})

test("<YuvaChat> keeps its session when a render passes a new identityToken function", async () => {
  const requests = serveChat()
  const counts: number[] = []
  const tokens: number[] = []
  const props = (render: number): Partial<YuvaChatProps> => ({
    layout: "embedded",
    identityToken: async () => {
      tokens.push(render)
      return identity("ada")
    },
    onUnread: ({ count }) => {
      counts.push(count)
      root.render(createElement(YuvaChat, { channel: "pk_react", server: "http://yuva.test", ...props(render + 1) }))
    },
  })
  await act(async () => {
    root.render(createElement(YuvaChat, { channel: "pk_react", server: "http://yuva.test", ...props(1) }))
    await pause(20)
  })
  await until(() => counts.includes(1))
  await act(() => pause(150))
  expect(counts.at(-1)).toBe(1)
  expect(requests.filter((route) => route === "POST /client/v1/session")).toHaveLength(1)

  const element = document.querySelector("yuva-chat") as YuvaChatHandle["element"]
  tokens.length = 0
  element!.setAttribute("server", "http://other.test")
  await until(() => tokens.length > 0)
  expect(tokens[0]).toBeGreaterThan(1)
})

test("<YuvaChat> signs out when identityToken is taken back", async () => {
  const requests = serveChat()
  const chat = await render({ layout: "embedded", identityToken: () => identity("ada") })
  await until(() => text(chat)!.includes("Ada's invoice"))
  expect(chat.element!.unread).toBe(1)

  await render({ layout: "embedded", identityToken: null })
  await until(() => text(chat)!.includes("Send us a message") && !text(chat)!.includes("Ada's invoice"))
  expect(text(chat)).toContain("Send us a message")
  expect(text(chat)).not.toContain("Ada's invoice")
  expect(chat.element!.unread).toBe(0)
  expect(requests).toContain("DELETE /client/v1/session")
})

test("<YuvaChat> without an identityToken does not sign anyone out when it mounts", async () => {
  localStorage.setItem(
    "yuva:pk_react",
    JSON.stringify({ visitor_id: "v1", session: { token: "visitor", expires_at: "2099-01-01T00:00:00Z", sub: null } })
  )
  const requests = serveChat()
  const chat = await render({ layout: "embedded", identityToken: null })
  await until(() => text(chat)!.includes("Send us a message"))
  expect(requests).toContain("GET /client/v1/session")
  expect(requests).not.toContain("DELETE /client/v1/session")
})

test("<YuvaChat> uses a token string that replaces a function", async () => {
  serveChat()
  const chat = await render({ layout: "embedded", identityToken: () => null })
  await until(() => text(chat)!.includes("Send us a message"))
  await render({ layout: "embedded", identityToken: identity("ada") })
  await until(() => text(chat)!.includes("Ada's invoice"))
  expect(text(chat)).toContain("Ada's invoice")
})
