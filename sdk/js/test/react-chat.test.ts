import { afterEach, beforeEach, expect, test } from "bun:test"
import { act, createElement, createRef } from "react"
import { createRoot, type Root } from "react-dom/client"
import { YuvaChat, type YuvaChatHandle, type YuvaChatProps } from "../src/react"

const realFetch = globalThis.fetch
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
})

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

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
  for (let i = 0; i < 50 && !requested.length; i++) await act(() => pause(10))
  expect(requested).toContain("/client/v1/channels/pk_react")
  expect(chat.element!.shadowRoot!.querySelector(".panel")!.textContent).not.toBe("")
})
