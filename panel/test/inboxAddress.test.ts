import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

import type { InboxAddress } from "@/features/inbox/address"

const ws = "ws_1"
const viewId = "0190d0a6-0000-7000-8000-000000000001"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { useInboxAddress } = await import("@/features/inbox/address")
const { ActiveFilters } = await import("@/features/inbox/filters/ActiveFilters")
const { EmptyList } = await import("@/features/inbox/EmptyList")
const { fromViewFilters, toViewFilters } = await import("@/features/inbox/views/filters")
const { keys } = await import("@/lib/keys")

async function open(
  route: string,
  viewFilters: Record<string, string> = {},
  found: Record<string, { id: string; number: number }[]> = {}
) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  qc.setQueryData(keys.view(ws, viewId), { id: viewId, name: "Pressing", filters: viewFilters })
  for (const [q, items] of Object.entries(found))
    qc.setQueryData(keys.conversations(ws, { q }), { pages: [{ items }], pageParams: [undefined] })
  const seen: InboxAddress[] = []
  const Page = () => {
    const address = useInboxAddress()
    seen.push(address)
    return h("div", null, h(ActiveFilters, { address }), h(EmptyList, { address }))
  }
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, h(Page))
      )
    )
  const { error, html } = await renderComponent(view, { route })
  qc.clear()
  assert.equal(error, undefined)
  const address = seen.at(-1)
  assert.ok(address)
  return { address, html }
}

test("several priorities and the priority order survive in the address", async () => {
  const start = await open("/inbox?view=all")
  assert.equal(start.address.narrowed, false)
  const to = start.address.href({ priority: "urgent,high", order: "priority" })
  const { address, html } = await open(to)
  assert.deepEqual(address.filters.priority, ["urgent", "high"])
  assert.equal(address.filters.sort, "priority")
  assert.equal(address.params.get("priority"), "urgent,high")
  assert.equal(address.href(), to)
  assert.match(html, /Priority: Urgent, High/)
})

test("an empty list under a priority filter offers to clear it", async () => {
  const { address, html } = await open("/inbox?view=all&priority=low")
  assert.equal(address.narrowed, true)
  assert.match(html, /Nothing matches these filters\./)
  assert.equal(address.href(address.cleared), "/inbox?view=all")
})

test("a saved view keeps the priorities and the order, and the address overrides them", async () => {
  const { address } = await open("/inbox?view=all&priority=urgent%2Chigh&order=priority")
  const stored = toViewFilters(address.filters)
  assert.deepEqual(stored, { priority: "urgent,high", sort: "priority" })
  assert.deepEqual(fromViewFilters(stored), { priority: ["urgent", "high"], sort: "priority" })
  const saved = await open(`/inbox?view=${viewId}`, stored)
  assert.deepEqual(saved.address.filters, address.filters)
  const changed = await open(`/inbox?view=${viewId}&priority=low&order=recent`, stored)
  assert.deepEqual(changed.address.filters, { priority: ["low"], sort: "last_activity" })
})

test("a searched number that nobody has says so", async () => {
  const { html } = await open("/inbox?q=%231234", {}, { "#1234": [] })
  assert.match(html.replace(/<!-- -->/g, ""), /No conversation #1234/)
})

test("a searched number outside the list's filters is offered to open, also after a merge", async () => {
  const { html } = await open("/inbox?view=todo&q=%231234", {}, { "#1234": [{ id: "cv_9", number: 1300 }] })
  assert.doesNotMatch(html, /No conversation/)
  assert.match(html, /href="\/inbox\/cv_9\?[^"]*q=%231234/)
})

test("results wait until the number typed is the one looked up", async () => {
  const { awaitsNumber } = await import("@/features/inbox/number")
  assert.equal(awaitsNumber("#1234", ""), true)
  assert.equal(awaitsNumber("#1234", "#123"), true)
  assert.equal(awaitsNumber(" #1234 ", "#1234"), false)
  assert.equal(awaitsNumber("refund", ""), false)
})

test("only # and digits are a number", async () => {
  const { searchedNumber } = await import("@/features/inbox/number")
  assert.equal(searchedNumber(" #1234 "), "1234")
  for (const q of ["1234", "#", "#12a", "order #1234"]) assert.equal(searchedNumber(q), undefined)
})
