import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Directory } from "@/features/contact/directory"
import type { Selection } from "@/hooks/use-selection"
import type { Contact, CustomField, SavedView } from "@/lib/api"

const ws = "ws_1"
const requests: URL[] = []
const sent: unknown[] = []
answerWith(async (request) => {
  requests.push(new URL(request.url))
  if (request.method === "POST") sent.push(await request.json())
  return new Response("", { status: 403 })
})

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { exportPeople } = await import("@/features/contact/peopleQueries")
const { PeopleFilterFields } = await import("@/features/contact/PeopleFilterFields")
const { ActiveFilters } = await import("@/features/contact/PeopleFilter")
const { usePeopleBulk } = await import("@/features/contact/PeopleBulk")
const { connectToasts } = await import("@/lib/toast")
const { useTagContacts } = await import("@/features/contact/queries")
const { useYesNoChoice } = await import("@/features/fields/value")
const { useDirectory } = await import("@/features/contact/directory")
const { filtersOf, queryOf, viewLink } = await import("@/features/contact/views")

const address =
  "tab=customers&open=1&blocked=1&undeliverable=1&sort=last_seen&q=+ada+&product=ib_1&attribute.plan=pro&attribute.vip=false&tag_id=tg_1,tg_2"

const field = (key: string, name: string, type: CustomField["type"], options: string[] = []) =>
  ({ id: key, object: "contact", key, name, type, options, position: 0, created_at: key }) as unknown as CustomField

const fields = [
  field("seats", "Seats", "number"),
  field("tier", "Tier", "select", ["Gold", "Silver"]),
  field("vip", "VIP", "checkbox"),
  { ...field("area", "Area", "text"), object: "conversation" } as CustomField,
]

const tags = [
  { id: "tg_1", name: "Partner", color: "#22c55e", created_at: "" },
  { id: "tg_2", name: "VIP club", color: "#ef4444", created_at: "" },
]

async function open(route: string, change: Partial<Directory> = {}) {
  return render(route, () => {
    const directory = { ...useDirectory(), ...change }
    return h("div", null, h(ActiveFilters, { directory }), h(PeopleFilterFields, { directory }))
  })
}

async function render(route: string, Page: () => React.ReactNode) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  qc.setQueryData(keys.customFields(ws), fields)
  qc.setQueryData(keys.contactTags(ws), tags)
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
    tag_id: ["tg_1", "tg_2"],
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
  assert.equal(filters.tag_id, "tg_1,tg_2")
  const link = new URL(viewLink({ id: "v_1", filters } as unknown as SavedView), "http://localhost")
  assert.deepEqual(queryOf(link.searchParams), queryOf(params))
})

test("an export asks for the filters without the order, or for the chosen people", async () => {
  await assert.rejects(exportPeople(queryOf(new URLSearchParams(address))))
  await assert.rejects(exportPeople({ id: ["ct_1", "ct_2"] }))
  const [all, chosen] = requests.splice(0)
  assert.equal(all.pathname, "/v1/contacts/export")
  assert.deepEqual(all.searchParams.getAll("tag_id"), ["tg_1", "tg_2"])
  all.searchParams.delete("tag_id")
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

test("a checkbox without a value can be set to No, and an answer can be cleared", async () => {
  const saved: unknown[] = []
  const choices: ReturnType<typeof useYesNoChoice>[] = []
  await render("/contacts", () => {
    for (const value of [undefined, false, true]) choices.push(useYesNoChoice(fields[2], value, (v) => saved.push(v)))
    return null
  })
  assert.deepEqual(
    choices.slice(0, 3).map((c) => c.value),
    [null, "No", "Yes"]
  )
  assert.deepEqual(choices[0].field.options, ["Yes", "No"])
  for (const picked of ["No", "Yes", null]) choices[0].onValue(picked)
  assert.deepEqual(saved, [false, true, null])
})

test("the picked tags have a chip each and are checked in the filter", async () => {
  const html = await open("/contacts?tag_id=tg_2,tg_gone")
  assert.match(html, /People tags: VIP club/)
  assert.match(html, /People tags: Unknown/)
  assert.doesNotMatch(html, /People tags: Partner/)
  assert.match(html, /<label[^>]*for="people-tag-tg_1"/)
  assert.match(html, /<label[^>]*for="people-tag-tg_2"/)
})

async function bulkMenu(people: Contact[]) {
  const selection = { count: people.length, has: () => true, stop: () => {} } as unknown as Selection
  let menu: ReturnType<typeof usePeopleBulk>["menu"] = []
  await render("/contacts", () => {
    menu = usePeopleBulk(people, selection).menu
    return null
  })
  return menu
}

test("a tag can be taken off only when somebody chosen carries one", async () => {
  const ids = async (tag_ids: string[]) =>
    (await bulkMenu([{ id: "ct_1", blocked: false, tag_ids } as unknown as Contact])).map((a) => a.id)
  assert.ok(!(await ids([])).includes("people-bulk-untag"))
  assert.ok((await ids(["tg_1"])).includes("people-bulk-untag"))
})

test("tags are changed for 100 people at a time", async () => {
  sent.length = 0
  let tag: ReturnType<typeof useTagContacts> | undefined
  await render("/contacts", () => {
    tag = useTagContacts()
    return null
  })
  const ids = Array.from({ length: 101 }, (_, i) => `ct_${i}`)
  await assert.rejects(tag!.mutateAsync({ ids, tagId: "tg_1", on: true }))
  assert.deepEqual(sent, [{ contact_ids: ids.slice(0, 100), add: ["tg_1"] }])
})

test("the selection menu says why more than 100 people cannot be exported", async () => {
  const shown: string[] = []
  const stop = connectToasts((text) => shown.push(text))
  const exportFor = async (n: number) => {
    const people = Array.from(
      { length: n },
      (_, i) => ({ id: `ct_${i}`, blocked: false, tag_ids: [] as string[] }) as unknown as Contact
    )
    shown.length = 0
    requests.length = 0
    ;(await bulkMenu(people)).find((a) => a.id === "people-bulk-export")?.run()
    return [...shown]
  }
  assert.deepEqual(await exportFor(101), ["Select at most 100 people to export them"])
  assert.equal(requests.length, 0)
  assert.doesNotMatch((await exportFor(100)).join(" "), /Select at most/)
  stop()
})
