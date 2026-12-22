import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

import type { Broadcast } from "@/lib/api"

const ws = "ws_1"
const requests: URL[] = []
globalThis.fetch = (async (request: Request) => {
  requests.push(new URL(request.url))
  return new Response("", { status: 403 })
}) as unknown as typeof fetch

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { downloadRecipients } = await import("@/features/broadcasts/broadcastQueries")
const { useDuplication } = await import("@/features/broadcasts/useDuplication")

const b = { id: "bc_1" } as Broadcast

async function actionsFor(role: string, mode: string) {
  const membership = { member_id: "mb_1", role, workspace: { id: ws, name: "Test", broadcasts: { mode } } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  const Actions = () =>
    h(
      "p",
      null,
      useDuplication(b)
        .map((a) => a.label)
        .join()
    )
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, h(Actions))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/broadcasts" })
  qc.clear()
  assert.equal(error, undefined)
  return html
}

test("the recipients download asks for the filters of the list", async () => {
  await assert.rejects(downloadRecipients("bc_1", "bounced", "ada", false, "tr"))
  await assert.rejects(downloadRecipients("bc_1", "", "", true, ""))
  const [filtered, replied] = requests.splice(0)
  assert.equal(filtered.pathname, "/v1/broadcasts/bc_1/deliveries/export")
  assert.deepEqual(Object.fromEntries(filtered.searchParams), { state: "bounced", q: "ada", locale: "tr" })
  assert.equal(replied.search, "?replied=true")
})

test("whoever may create a broadcast may duplicate one", async () => {
  assert.match(await actionsFor("admin", "on"), /Duplicate/)
  assert.doesNotMatch(await actionsFor("agent", "on"), /Duplicate/)
  assert.doesNotMatch(await actionsFor("owner", "off"), /Duplicate/)
})
