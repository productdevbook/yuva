import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

import type { Directory } from "@/features/contact/directory"
import type { CustomField, SavedView } from "@/lib/api"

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
const { keys } = await import("@/lib/keys")
const { exportPeople } = await import("@/features/contact/peopleQueries")
const { PeopleFilterFields } = await import("@/features/contact/PeopleFilterFields")
const { ActiveFilters } = await import("@/features/contact/PeopleFilter")
const { useDirectory } = await import("@/features/contact/directory")
const { filtersOf, queryOf, viewLink } = await import("@/features/contact/views")

const address =
  "tab=customers&open=1&blocked=1&undeliverable=1&sort=last_seen&q=+ada+&product=ib_1&attribute.plan=pro&attribute.vip=false"

const field = (key: string, name: string, type: CustomField["type"], options: string[] = []) =>
  ({ id: key, object: "contact", key, name, type, options, position: 0, created_at: key }) as unknown as CustomField

const fields = [
  field("seats", "Seats", "number"),
  field("tier", "Tier", "select", ["Gold", "Silver"]),
  field("vip", "VIP", "checkbox"),
  { ...field("area", "Area", "text"), object: "conversation" } as CustomField,
]

async function open(route: string, change: Partial<Directory> = {}) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  qc.setQueryData(keys.customFields(ws), fields)
  const Page = () => {
    const directory = { ...useDirectory(), ...change }
    return h("div", null, h(ActiveFilters, { directory }), h(PeopleFilterFields, { directory }))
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
  return html.replace(/<!-- -->/g, "")
}

test("every filter in the address becomes a parameter of the API", () => {
  assert.deepEqual(queryOf(new URLSearchParams(address)), {
    kind: "known",
    has_open: true,
    blocked: true,
    undeliverable: true,
    sort: "last_seen",
    q: "ada",
    product_inbox_id: "ib_1",
    "attribute.plan": "pro",
    "attribute.vip": "false",
  })
  assert.deepEqual(queryOf(new URLSearchParams("tab=visitors&blocked=0&attribute.a%20b=1&attribute.x=&view=v_1")), {
    kind: "visitor",
  })
})

test("a saved view keeps every filter and opens the same list", () => {
  const params = new URLSearchParams(address)
  const filters = filtersOf(params)
  assert.equal(filters.blocked, "true")
  assert.equal(filters.undeliverable, "true")
  const link = new URL(viewLink({ id: "v_1", filters } as unknown as SavedView), "http://localhost")
  assert.deepEqual(queryOf(link.searchParams), queryOf(params))
})

test("an export asks for the filters without the order, or for the chosen people", async () => {
  await assert.rejects(exportPeople(queryOf(new URLSearchParams(address))))
  await assert.rejects(exportPeople({ id: ["ct_1", "ct_2"] }))
  const [all, chosen] = requests.splice(0)
  assert.equal(all.pathname, "/v1/contacts/export")
  assert.deepEqual(Object.fromEntries(all.searchParams), {
    kind: "known",
    has_open: "true",
    blocked: "true",
    undeliverable: "true",
    q: "ada",
    product_inbox_id: "ib_1",
    "attribute.plan": "pro",
    "attribute.vip": "false",
  })
  assert.equal(chosen.search, "?id=ct_1&id=ct_2")
})

test("every contact field has a filter, and the chips use its name and type", async () => {
  const html = await open("/contacts?attribute.seats=5&attribute.vip=false&attribute.tier=Bronze")
  for (const name of ["Seats", "Tier", "VIP"]) assert.match(html, new RegExp(`<label[^>]*>${name}</label>`))
  assert.doesNotMatch(html, /Area/)
  assert.match(html, /id="people-field-seats"[^>]*value="5"|value="5"[^>]*id="people-field-seats"/)
  assert.match(html, /VIP: No/)
  assert.match(html, /<span class="truncate">Bronze<\/span>/)
})

test("a refused value shows the API's message under its input", async () => {
  const detail = "seats must be a number"
  const refused = { field: "attribute.seats", detail } as Directory["refused"]
  const html = await open("/contacts?attribute.seats=abc", { refused })
  assert.match(html, /aria-describedby="people-field-seats-error"/)
  assert.match(html, new RegExp(`id="people-field-seats-error"[^>]*>${detail}<`))
})
