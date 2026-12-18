import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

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
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ConversationView } = await import("@/features/conversation/ConversationView")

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

test("a loaded conversation renders its title on a direct load", async () => {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "conversation", conversation.id], conversation)
  qc.setQueryData(["ws", ws, "inboxes"], [])
  const noop = () => {}
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { memberships: [membership] }, membership, onSwitch: noop },
          h(
            Suspense,
            { fallback: null },
            h(ConversationView, { id: conversation.id, active: true, onNext: noop, onReturn: noop, onLeave: noop })
          )
        )
      )
    )
  const { error, html } = await renderComponent(view, {
    route: `/inbox/${conversation.id}`,
    params: { conversationId: conversation.id },
  })
  qc.clear()
  assert.equal(error, undefined)
  assert.match(html, /Order went missing/)
})
