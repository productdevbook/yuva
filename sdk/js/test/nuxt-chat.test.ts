import { afterEach, beforeEach, expect, mock, test } from "bun:test"
import { createApp, h, nextTick, ref, type App } from "vue"
import type { YuvaChat as YuvaChatComponent } from "../src/nuxt/runtime/components"
import type { Theme } from "../src/types"

void mock.module("#imports", () => ({
  useRuntimeConfig: () => ({ public: { yuva: { channel: "pk_nuxt", server: "http://yuva.test" } } }),
}))

const realFetch = globalThis.fetch
let app: App | undefined

beforeEach(() => {
  globalThis.fetch = (async () => new Response(null, { status: 503 })) as unknown as typeof fetch
})

afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  globalThis.fetch = realFetch
})

test("Nuxt <YuvaChat> passes the theme and its changes", async () => {
  const { YuvaChat } = await import("../src/nuxt/runtime/components")
  const theme = ref<Theme | undefined>("dark")
  const container = document.createElement("div")
  document.body.append(container)
  app = createApp({ render: () => h(YuvaChat, { theme: theme.value }) })
  app.mount(container)
  const element = container.querySelector("yuva-chat")!
  expect(element.getAttribute("theme")).toBe("dark")
  theme.value = "light"
  await nextTick()
  expect(element.getAttribute("theme")).toBe("light")
  theme.value = undefined
  await nextTick()
  expect(element.hasAttribute("theme")).toBe(false)
})

test("Nuxt <YuvaChat> passes the launcher, emits the events and exposes open, close and compose", async () => {
  const { YuvaChat } = await import("../src/nuxt/runtime/components")
  const chat = ref<InstanceType<typeof YuvaChatComponent> | null>(null)
  const events: unknown[] = []
  const container = document.createElement("div")
  document.body.append(container)
  app = createApp({
    render: () =>
      h(YuvaChat, {
        ref: chat,
        launcher: "hidden",
        onOpen: () => events.push("open"),
        onClose: () => events.push("close"),
        onUnread: ({ count }: { count: number }) => events.push(["unread", count]),
        onConversationStarted: (detail: { conversationId: string }) => events.push(["started", detail]),
        onMessageSent: (detail: { conversationId: string }) => events.push(["sent", detail]),
      }),
  })
  app.mount(container)

  await chat.value!.open()
  const element = chat.value!.element!
  expect(element.getAttribute("channel")).toBe("pk_nuxt")
  expect(element.shadowRoot!.querySelector(".launcher")).toBeNull()
  expect(element.isOpen).toBe(true)
  await chat.value!.close()
  expect(element.isOpen).toBe(false)
  await chat.value!.compose({ text: "Hello" })
  expect(element.isOpen).toBe(true)
  expect(events.filter((event) => typeof event === "string")).toEqual(["open", "close", "open"])

  element.dispatchEvent(new CustomEvent("yuva-unread", { detail: { count: 2 } }))
  element.dispatchEvent(new CustomEvent("yuva-conversation-started", { detail: { conversationId: "c1" } }))
  element.dispatchEvent(new CustomEvent("yuva-message-sent", { detail: { conversationId: "c1" } }))
  expect(events.slice(-3)).toEqual([
    ["unread", 2],
    ["started", { conversationId: "c1" }],
    ["sent", { conversationId: "c1" }],
  ])
})
