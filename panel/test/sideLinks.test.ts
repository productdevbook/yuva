import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { keys } = await import("@/lib/keys")
const { SessionProvider } = await import("@/lib/session")
const { SideLinks } = await import("@/app/SideMenu")

const ws = "ws_1"

test("the sidebar leads to Deliverability, Senders and the Public pages summary", async () => {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.inboxes(ws), [])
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
          h(SideLinks)
        )
      )
    )
  const result = await renderComponent(view, { route: "/broadcasts/senders" })
  qc.clear()
  assert.equal(result.error, undefined)
  const here = /<a[^>]*aria-current="page"[^>]*>/.exec(result.html)?.[0] ?? ""
  for (const to of ["/broadcasts/deliverability", "/broadcasts/senders", "/public"])
    assert.match(result.html, new RegExp(`href="${to}"`))
  assert.match(here, /href="\/broadcasts\/senders"/)
})
