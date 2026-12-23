import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { MemberPage } = await import("@/features/settings/team/MemberPage")

const ws = "ws_1"

test("an agent sees a teammate's job title", async () => {
  const membership = { member_id: "mb_1", role: "agent", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  qc.setQueryData(["ws", ws, "teams"], [])
  qc.setQueryData(
    ["ws", ws, "members"],
    [
      { id: "mb_1", name: "Me", email: "me@example.com", role: "agent", created_at: "2026-01-01T00:00:00Z" },
      {
        id: "mb_2",
        name: "Ana Su",
        email: "ana@example.com",
        role: "admin",
        title: "Head of support",
        created_at: "2026-01-01T00:00:00Z",
      },
    ]
  )
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { person: {}, memberships: [membership] }, membership, onSwitch: () => {} },
          h(MemberPage)
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/team/mb_2", params: { memberId: "mb_2" } })
  qc.clear()
  assert.equal(error, undefined)
  assert.match(html, /Ana Su/)
  assert.match(html, /Job title<\/dt><dd[^>]*><bdi>Head of support<\/bdi>/)
})
