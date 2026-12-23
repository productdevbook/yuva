import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { WorkspaceRows } = await import("@/features/settings/workspace/WorkspacePage")

const ws = "ws_1"

async function render(mode: string) {
  const broadcasts = { mode, status: "allowed", sent_today: 0, by_keys: false, require_signoff: false }
  const workspace = { id: ws, name: "Test", broadcasts }
  const membership = { member_id: "mb_1", role: "owner", workspace }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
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
          h(WorkspaceRows as never, { w: { ...workspace, week_start: "monday" } })
        )
      )
    )
  const result = await renderComponent(view, { route: "/settings/workspace" })
  qc.clear()
  assert.equal(result.error, undefined)
  return result.html.replace(/<!-- -->/g, "")
}

test("workspace settings say so when the server has broadcasts off", async () => {
  const off = await render("off")
  assert.doesNotMatch(off, /Can send/)
  assert.match(off, /Turned off/)
  assert.match(off, /Broadcasts are turned off on this server/)
  const on = await render("on")
  assert.match(on, /Can send/)
  assert.doesNotMatch(on, /Broadcasts are turned off on this server/)
})
