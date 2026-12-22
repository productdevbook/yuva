import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Contact, ContactDataExport } from "@/lib/api"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider, QueryObserver } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { DataExports } = await import("@/features/contact/DataExportDialog")
const { dataExportsQuery, useDataExportActions } = await import("@/features/contact/dataExports")
const { usePersonActions } = await import("@/features/contact/ContactPage")

const ws = "ws_1"
const id = "ct_1"

const made = (change: Partial<ContactDataExport>): ContactDataExport => ({
  id: "ex_1",
  contact_id: id,
  status: "done",
  include_internal_notes: false,
  include_attachments: true,
  created_at: "2026-12-01T10:00:00Z",
  expires_at: "2026-12-08T10:00:00Z",
  ...change,
})

const ready = made({ size_bytes: 3 * 1024 * 1024, download_url: "/v1/contacts/ct_1/data-exports/ex_1/download" })
const tooLarge = made({ status: "failed", error: "too_large" })

async function render(Child: () => React.ReactNode, items: ContactDataExport[] = [], role = "owner") {
  const membership = { member_id: "mb_1", role, workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.contactDataExports(ws, id), { items })
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, h(Child))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/contacts" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

const body = (...items: ContactDataExport[]) =>
  render(() => h(DataExports, { contactId: id, onClose: () => {} }), items)

test("only owners and admins get the action", async () => {
  const labels = async (role: string) => {
    let seen: string[] = []
    await render(
      () => {
        seen = usePersonActions({ id, blocked: false } as Contact, "Ada", () => {}).actions.map((a) => a.id)
        return null
      },
      [],
      role
    )
    return seen
  }
  assert.ok((await labels("owner")).includes("person-export"))
  assert.ok((await labels("admin")).includes("person-export"))
  assert.ok(!(await labels("agent")).includes("person-export"))
})

test("without an export the dialog asks, with attachments on and internal notes off", async () => {
  const html = await body()
  assert.match(html, /Include internal notes/)
  assert.match(html, /Include attachments/)
  assert.deepEqual(
    [...html.matchAll(/aria-checked="(true|false)"/g)].map((m) => m[1]),
    ["false", "true"]
  )
  assert.match(html, />Export</)
})

test("an export in the making says so and asks for no other", async () => {
  for (const status of ["queued", "running"] as const) {
    const html = await body(made({ status }))
    assert.match(html, /Preparing/)
    assert.match(html, /You can close this; the file stays for 7 days/)
    assert.doesNotMatch(html, /Include attachments|>Export<|>Download</)
  }
})

test("a finished export has its size, expiry, download and delete", async () => {
  const html = await body(ready)
  assert.match(html, /3 MB/)
  assert.match(html, /Expires Dec 8, 2026/)
  assert.match(html, /href="\/v1\/contacts\/ct_1\/data-exports\/ex_1\/download"/)
  assert.match(html, /aria-label="Delete"/)
})

test("only an export that was too large with attachments offers to go without them", async () => {
  assert.match(await body(tooLarge), />Export without attachments</)
  const without = await body({ ...tooLarge, include_attachments: false })
  assert.match(without, /The file is too large/)
  assert.doesNotMatch(without, /Export without attachments/)
  const internal = await body(made({ status: "failed", error: "internal" }))
  assert.match(internal, /The export failed on the server/)
  assert.doesNotMatch(internal, /Export without attachments/)
  assert.doesNotMatch(await body(ready, { ...tooLarge, id: "ex_0" }), /too large/)
})

test("the list is asked again every 3 seconds only while an export is unfinished", () => {
  const every = (...items: ContactDataExport[]) => {
    const qc = new QueryClient()
    const options = dataExportsQuery(ws, id)
    qc.setQueryData(options.queryKey, { items })
    const query = new QueryObserver(qc, options).getCurrentQuery()
    const interval = options.refetchInterval
    const out = typeof interval === "function" ? interval(query as never) : interval
    qc.clear()
    return out
  }
  assert.equal(every(), false)
  assert.equal(every(ready, tooLarge), false)
  assert.equal(every(made({ status: "queued" }), ready), 3000)
  assert.equal(every(made({ status: "running" })), 3000)
})

test("a refused fourth export keeps its status, and the choices reach the API", async () => {
  const sent: unknown[] = []
  answerWith(async (request) => {
    sent.push([request.method, new URL(request.url).pathname, await request.json()])
    return Response.json({ code: "rate_limited" }, { status: 429 })
  })
  let actions: ReturnType<typeof useDataExportActions> | undefined
  await render(() => {
    actions = useDataExportActions(id)
    return null
  })
  const choice = { include_internal_notes: true, include_attachments: false }
  await assert.rejects(actions!.create.mutateAsync(choice), { status: 429 })
  assert.deepEqual(sent, [["POST", "/v1/contacts/ct_1/data-exports", choice]])
})
