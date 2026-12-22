import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const ws = "ws_1"
const at = "2026-12-01T10:00:00Z"

const { createElement: h, Suspense } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ConversationView } = await import("@/features/conversation/ConversationView")

const conversation = {
  id: "cv_1",
  number: 1234,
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
  follower_ids: ["mb_2", "mb_1"],
  snooze_returned_at: at,
  created_at: at,
  updated_at: at,
  last_message_at: at,
}

test("a loaded conversation renders its title on a direct load", async () => {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "conversation", conversation.id], conversation)
  qc.setQueryData(["ws", ws, "inboxes"], [])
  qc.setQueryData(["ws", ws, "members"], [{ id: "mb_2", name: "Ana Su", email: "ana@example.com", role: "agent" }])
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
  const text = html.replace(/<!-- -->/g, "")
  assert.equal(text.match(/#1234/g)?.length, 1)
  assert.equal(text.match(/Back from snooze/g)?.length, 1)
})
