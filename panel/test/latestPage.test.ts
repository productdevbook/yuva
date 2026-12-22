import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import type { Conversation } from "@/lib/api"

import "./browser.ts"

const ws = "ws_1"
const at = "2026-12-01T10:00:00Z"
const later = "2026-12-01T10:05:00Z"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { applyEvent } = await import("@/lib/live")
const { CurrentContext } = await import("@/features/conversation/current")
const { useConversation } = await import("@/features/conversation/queries")
const { Links } = await import("@/features/conversation/details/Links")

const start = "https://www.example.com/pricing"
const conversation = {
  id: "cv_1",
  number: 1,
  inbox_id: "ib_1",
  contact_id: "ct_1",
  channel_kind: "chat",
  kind: "conversation",
  status: "open",
  priority: "none",
  spam: false,
  labels: [],
  page: { page_url: start, page_title: "Pricing" },
  latest_page: { url: start, title: "Pricing", seen_at: at },
  last_activity_at: at,
  updated_at: at,
} as unknown as Conversation

function Open() {
  const c = useConversation("cv_1").data!
  return h(CurrentContext.Provider, { value: { c, editable: true } as never }, h(Links))
}

async function links(c: Conversation, update?: Conversation) {
  const membership = { member_id: "mb_1", role: "agent", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.conversation(ws, c.id), c)
  if (update) applyEvent(qc, { ws, memberId: "mb_1" }, { type: "conversation.updated", data: update })
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, h(Open))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/inbox/cv_1" })
  qc.clear()
  assert.equal(error, undefined)
  return [...html.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a><span[^>]*>([^<]*)<\/span>/g)].map((m) => m.slice(1))
}

const startRow = [start, "Pricing", "Page"]

test("the latest page shows only when it is not the start page", async () => {
  assert.deepEqual(await links(conversation), [startRow])
  assert.deepEqual(await links({ ...conversation, latest_page: undefined }), [startRow])
  const latest_page = { url: "https://www.example.com/checkout", title: "Checkout", seen_at: later }
  assert.deepEqual(await links({ ...conversation, latest_page }), [
    startRow,
    [latest_page.url, "Checkout", "Latest page"],
  ])
  assert.deepEqual(await links({ ...conversation, page: undefined, latest_page }), [
    [latest_page.url, "Checkout", "Latest page"],
  ])
})

test("a page without a title shows its host and path", async () => {
  const latest_page = { url: "https://www.example.com/docs/api", seen_at: later }
  const rows = await links({ ...conversation, latest_page })
  assert.deepEqual(rows[1], [latest_page.url, "www.example.com/docs/api", "Latest page"])
})

test("conversation.updated moves the open conversation's latest page", async () => {
  const update = (url: string) => ({ ...conversation, latest_page: { url, seen_at: later }, updated_at: later })
  const moved = update("https://www.example.com/checkout")
  assert.deepEqual(await links(conversation, moved), [
    startRow,
    ["https://www.example.com/checkout", "www.example.com/checkout", "Latest page"],
  ])
  assert.deepEqual(await links(moved, update(start)), [startRow])
})
