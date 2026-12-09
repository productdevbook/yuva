import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { after, before, test } from "node:test"
import { fileURLToPath } from "node:url"

import type { ComponentType, ReactNode } from "react"
import type { ViteDevServer } from "vite"

const root = fileURLToPath(new URL("..", import.meta.url))
const ws = "ws_1"
const at = "2026-12-01T10:00:00Z"

// The panel's stores pass no server snapshot; the client one stands in so the tree renders on the server.
const react = createRequire(import.meta.url)("react")
const clientStore = react.useSyncExternalStore
react.useSyncExternalStore = (subscribe: unknown, get: () => unknown, server?: () => unknown) =>
  clientStore(subscribe, get, server ?? get)

const events = { addEventListener: () => {}, removeEventListener: () => {} }
Object.assign(globalThis, events, {
  window: globalThis,
  location: new URL("http://localhost/inbox"),
  document: { ...events, documentElement: { classList: { contains: () => false } }, visibilityState: "visible" },
  matchMedia: () => ({ matches: false, ...events }),
})

const { createElement: h, Suspense } = await import("react")
const { renderToPipeableStream } = await import("react-dom/server")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { MemoryRouter } = await import("react-router")
const { createServer } = await import("vite")
const { lingui } = await import("@lingui/vite-plugin")

let vite: ViteDevServer

before(async () => {
  vite = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [lingui({ macroTransform: true, configPath: `${root}lingui.build.config.ts` })],
    resolve: { alias: { "@": `${root}src` } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: "custom",
  })
})

after(() => vite?.close())

const conversation = {
  id: "cv_1",
  workspace_id: ws,
  inbox_id: "ib_1",
  inbox_purpose: "support",
  channel_id: "ch_1",
  channel_kind: "chat",
  contact_id: "ct_1",
  kind: "conversation",
  subject: "Order went missing",
  status: "open",
  priority: "none",
  labels: [],
  fields: {},
  created_at: at,
  updated_at: at,
  last_message_at: at,
}

function render(element: ReactNode) {
  return new Promise<{ errors: unknown[]; html: string }>((resolve) => {
    const errors: unknown[] = []
    const decoder = new TextDecoder()
    let html = ""
    const stream = renderToPipeableStream(element, {
      onError: (err) => void errors.push(err),
      onShellError: (err) => resolve({ errors: [...errors, err], html }),
      onAllReady: () => {
        stream.pipe({
          write: (chunk: Uint8Array | string) =>
            void (html += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true })),
          end: () => resolve({ errors, html }),
          on: () => {},
          once: () => {},
          emit: () => {},
          removeListener: () => {},
        } as unknown as NodeJS.WritableStream)
      },
    })
    setTimeout(() => stream.abort(), 5000).unref()
  })
}

test("a loaded conversation renders its title on a direct load", async () => {
  const session = await vite.ssrLoadModule("/src/lib/session.tsx")
  const view = await vite.ssrLoadModule("/src/features/conversation/ConversationView.tsx")
  const ConversationView = view.ConversationView as ComponentType<Record<string, unknown>>
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "conversation", conversation.id], conversation)
  qc.setQueryData(["ws", ws, "inboxes"], [])
  const noop = () => {}
  const { errors, html } = await render(
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          MemoryRouter,
          { initialEntries: [`/inbox/${conversation.id}`] },
          h(
            session.SessionProvider,
            { me: { memberships: [membership] }, membership, onSwitch: noop },
            h(
              Suspense,
              { fallback: null },
              h(ConversationView, { id: conversation.id, active: true, onNext: noop, onReturn: noop, onLeave: noop })
            )
          )
        )
      )
    )
  )
  qc.clear()
  const messages = errors.map((e) => (e instanceof Error ? e.message : String(e)))
  assert.deepEqual(messages, [])
  assert.match(html, /Order went missing/)
})
