import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const ws = "ws_1"
const at = "2026-12-01T10:00:00Z"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ConversationRow } = await import("@/features/inbox/ConversationRow")

const c = {
  id: "cv_1",
  number: 1234,
  inbox_id: "ib_1",
  inbox_purpose: "support",
  contact_id: "ct_1",
  contact: { id: "ct_1", name: "Alex Morgan" },
  kind: "conversation",
  subject: "Order went missing",
  status: "open",
  priority: "normal",
  labels: [],
  fields: {},
  message_count: 1,
  last_activity_at: at,
}

async function rowHtml(changes: object = {}) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const pick = { checked: false, selecting: false, onToggle: () => {} }
  const row = { c: { ...c, ...changes }, to: "/inbox/cv_1", waiting: false, current: false, cursor: false, pick }
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { memberships: [membership] }, membership, onSwitch: () => {} },
          h(ConversationRow as never, row)
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/inbox" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

test("a row shows the conversation's number in the wide and in the phone layout", async () => {
  assert.equal((await rowHtml()).match(/#1234/g)?.length, 2)
})

test("a row says it is back from snooze in both layouts, only while the conversation carries the mark", async () => {
  assert.equal((await rowHtml({ snooze_returned_at: at })).match(/Back from snooze/g)?.length, 2)
  assert.doesNotMatch(await rowHtml(), /Back from snooze/)
})
