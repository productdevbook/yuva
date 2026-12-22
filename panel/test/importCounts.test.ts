import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { ListImport, ListImportCounts } from "@/lib/api"

const ws = "ws_1"
answerWith(async () => new Response("", { status: 403 }))

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { Result } = await import("@/features/broadcasts/lists/import/Outcome")
const { ContactImports } = await import("@/features/contact/import/ContactImports")

const clean: ListImportCounts = {
  valid: 5,
  existing: 3,
  invalid_email: 0,
  no_mail_domain: 0,
  role_address: 0,
  duplicate: 0,
  suppressed: 0,
  opted_out: 0,
  unsubscribed: 0,
  added: 5,
  created_contacts: 2,
  unknown_tags: 0,
  not_tagged: 0,
}

const done = (counts: ListImportCounts) =>
  ({ id: "im_1", state: "done", filename: "people.csv", counts, rows_total: 8, rows_done: 8 }) as ListImport

async function render(node: unknown, route: string, imp: ListImport) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "contact-imports", "one", imp.id], imp)
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(
          SessionProvider as never,
          { me: { memberships: [membership] }, membership, onSwitch: () => {} },
          node as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

const views: [string, (imp: ListImport) => Promise<string>][] = [
  ["a list import", (imp) => render(h(Result, { listId: "ls_1", imp }), "/lists/ls_1", imp)],
  ["a contact import", (imp) => render(h(ContactImports), "/contacts?import=im_1", imp)],
]

for (const [what, show] of views)
  test(`${what} shows rows imported without their tags and offers their download`, async () => {
    const html = await show(done({ ...clean, not_tagged: 3 }))
    assert.match(html, /Imported without tags/)
    assert.match(html, /Download the rows left out/)
    const nothing = await show(done(clean))
    assert.match(nothing, /Import finished/)
    assert.doesNotMatch(nothing, /Imported without tags|Download the rows left out/)
  })
