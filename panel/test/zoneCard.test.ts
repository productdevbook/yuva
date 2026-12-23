import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ZoneRow } = await import("@/features/settings/you/ProfileCards")

async function render(time_zone?: string) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: "ws_1", name: "Test" } }
  const me = { person: { name: "Eva", time_zone }, memberships: [membership] }
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: new QueryClient() },
        h(SessionProvider as never, { me, membership, onSwitch: () => {} }, h(ZoneRow))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/settings/profile" })
  assert.equal(error, undefined)
  return html
}

test("an unset time zone shows the browser's zone as a suggestion", async () => {
  const html = await render()
  assert.match(html, /Not set yet/)
})

test("a saved time zone shows itself and no suggestion", async () => {
  const html = await render("Asia/Tokyo")
  assert.match(html, /Tokyo/)
  assert.ok(!html.includes("Not set yet"))
})
