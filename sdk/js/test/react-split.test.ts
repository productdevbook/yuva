import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import * as React from "react"
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { ApiError, type ClientConversation, type ClientRealtimeMessage } from "../src/client/api"
import type { YuvaClient } from "../src/client/client"
import { useConversations, useMessages, YuvaProvider } from "../src/react"

const at = "2026-10-13T10:00:00Z"
const split = "2026-10-13T11:00:00Z"
const wait = () => new Promise((resolve) => setTimeout(resolve, 80))
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
})

test("useMessages and useConversations load again when split_at changes", async () => {
  const handlers = new Set<(message: ClientRealtimeMessage) => void>()
  const calls: string[] = []
  let bodies = ["Hello", "Another question"]
  let conversation: Partial<ClientConversation> = { id: "c1", created_at: at }
  const client = {
    on: (type: string, handler: (message: ClientRealtimeMessage) => void) => {
      if (type !== "event") return () => undefined
      handlers.add(handler)
      return () => handlers.delete(handler)
    },
    listConversations: async () => {
      calls.push("conversations")
      return { items: [conversation] }
    },
    listMessages: async () => {
      calls.push("messages")
      return { items: bodies.map((body, i) => ({ id: `m${i}`, conversation_id: "c1", body, created_at: at })) }
    },
  } as unknown as YuvaClient

  function Thread() {
    const { conversations } = useConversations()
    const { messages } = useMessages("c1")
    return createElement("p", null, `${conversations[0]?.split_at ?? "-"} ${messages.map((m) => m.body).join(",")}`)
  }
  await act(async () => {
    root.render(createElement(YuvaProvider, { client, connect: false }, createElement(Thread)))
  })
  expect(document.querySelector("p")!.textContent).toBe("- Hello,Another question")

  const update = (split_at?: string) =>
    act(async () => {
      const data = { id: "c1", status: "open", can_rate: false, updated_at: at, split_at }
      for (const handler of handlers)
        handler({
          id: 1,
          type: "conversation.updated",
          conversation_id: "c1",
          created_at: at,
          data,
        } as ClientRealtimeMessage)
      if (split_at) for (const handler of handlers) handler({ type: "resync_required" } as ClientRealtimeMessage)
      await wait()
    })
  calls.length = 0
  await update()
  expect(calls).toEqual([])

  bodies = ["Hello"]
  conversation = { ...conversation, split_at: split }
  await update(split)
  expect(calls.sort()).toEqual(["conversations", "messages"])
  expect(document.querySelector("p")!.textContent).toBe(`${split} Hello`)
})

async function shadcnHook() {
  const registry = join(import.meta.dir, "../../shadcn/registry/yuva")
  const outdir = await mkdtemp(join(tmpdir(), "yuva-hook-"))
  try {
    const built = await Bun.build({
      entrypoints: [join(registry, "hooks/use-yuva-chat.tsx")],
      outdir,
      target: "bun",
      plugins: [
        {
          name: "registry",
          setup(build) {
            build.onResolve({ filter: /^react$/ }, () => ({
              path: Bun.resolveSync("react", import.meta.dir),
              external: true,
            }))
            build.onResolve({ filter: /^useyuva$/ }, () => ({
              path: join(import.meta.dir, "../src/index.ts"),
              external: true,
            }))
            build.onResolve({ filter: /^@\/lib\// }, ({ path }) => ({ path: join(registry, `${path.slice(2)}.ts`) }))
          },
        },
      ],
    })
    return (await import(built.outputs[0]!.path)).useYuvaChat
  } finally {
    await rm(outdir, { recursive: true })
  }
}

test("the shadcn chat hook loads a split conversation again once and keeps an unsent message", async () => {
  const useYuvaChat = await shadcnHook()

  const calls: string[] = []
  let bodies = ["Hello", "Another question"]
  let conversation: Partial<ClientConversation> = { id: "c1", created_at: at }
  let receive: (message: unknown) => void = () => undefined
  const session = { inbox: { chat: {} }, contact: { id: "p1" } }
  const client = {
    channel: "pk",
    on: (type: string, handler: typeof receive) => {
      if (type === "event") receive = handler
      return () => undefined
    },
    start: async () => session,
    connect: async () => undefined,
    disconnect: () => undefined,
    listConversations: async () => {
      calls.push("conversations")
      return { items: [] }
    },
    getConversation: async () => conversation,
    listMessages: async () => {
      calls.push("messages")
      return {
        items: bodies.map((body, i) => ({
          id: `m${i}`,
          conversation_id: "c1",
          direction: "in",
          author: { type: "contact" },
          attachments: [],
          body,
          created_at: at,
        })),
      }
    },
    sendMessage: async () => {
      throw new ApiError(500, "internal")
    },
  }
  const view: { chat?: any } = {}
  const states: [string | undefined, boolean][] = []
  function Chat() {
    const chat = useYuvaChat({ client })
    React.useLayoutEffect(() => {
      view.chat = chat
      states.push([chat.conversation?.id, chat.threadLoading])
    })
    return null
  }
  await act(async () => root.render(createElement(Chat)))
  await act(async () => view.chat.open("c1"))
  await act(async () => view.chat.send({ body: "Not sent" }))
  const shown = () => view.chat.messages.map((message: { body: string }) => message.body)
  expect(shown()).toEqual(["Hello", "Another question", "Not sent"])

  calls.length = 0
  states.length = 0
  bodies = ["Hello"]
  conversation = { ...conversation, split_at: split }
  await act(async () => {
    const data = { id: "c1", status: "open", can_rate: false, updated_at: at, split_at: split }
    receive({ type: "conversation.updated", conversation_id: "c1", data })
    await wait()
  })
  expect(shown()).toEqual(["Hello", "Not sent"])
  expect(calls.sort()).toEqual(["conversations", "messages"])
  await act(async () => {
    receive({
      type: "conversation.updated",
      conversation_id: "c1",
      data: { id: "c1", status: "open", split_at: split },
    })
    await wait()
  })
  expect(calls).toHaveLength(2)

  await act(async () => {
    receive({ type: "resync_required" })
    receive({ type: "conversation.updated", conversation_id: "c1", data: { id: "c1", split_at: at } })
    await wait()
  })
  expect(calls).toHaveLength(4)
  expect(shown()).toEqual(["Hello", "Not sent"])
  expect(states.every(([id, loading]) => id === "c1" && !loading)).toBe(true)
})
