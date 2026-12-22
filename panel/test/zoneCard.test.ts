import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ZoneCard } = await import("@/features/settings/you/ProfileCards")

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
        h(SessionProvider as never, { me, membership, onSwitch: () => {} }, h(ZoneCard))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/settings/profile" })
  assert.equal(error, undefined)
  return html
}

const offersSave = (html: string) => /<button[^>]*type="submit"[^>]*>/.exec(html)![0].includes(" bg-primary ")

test("a suggested time zone can be saved but is not an unsaved change", async () => {
  const html = await render()
  assert.match(html, /Not set yet/)
  assert.ok(!html.includes("Unsaved changes"))
  assert.ok(offersSave(html))
})

test("a saved time zone leaves nothing to save", async () => {
  const html = await render("Asia/Tokyo")
  assert.match(html, /Asia\/Tokyo/)
  assert.ok(!html.includes("Unsaved changes"))
  assert.ok(!offersSave(html))
})
