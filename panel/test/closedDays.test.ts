import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ClosedDays, ClosureEditor } = await import("@/features/settings/products/ClosedDays")
const { closureProblem, closureRows } = await import("@/features/settings/products/closures")

const membership = { member_id: "mb_1", role: "owner", workspace: { id: "ws_1", name: "Test" } }
const winter = { from: "2026-12-24", to: "2027-01-01", yearly: true, name: "Winter break" }
const day = { from: "2026-04-23", to: "2026-04-23", yearly: false, name: "" }
const inbox = (closures: unknown[]) => ({
  id: "in_1",
  business_hours: { enabled: false, intervals: [], closures },
})

async function render(child: unknown) {
  const qc = new QueryClient()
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
          child as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/settings" })
  assert.equal(error, undefined)
  return html
}

const list = (closures: unknown[], locked = false) =>
  render(h(ClosedDays, { inbox: inbox(closures), zoneName: "Berlin (GMT+1)", locked } as never))

test("closed days are listed by date, a yearly one without its year", async () => {
  const text = (await list([winter, day])).replace(/<[^>]*>/g, "|")
  assert.match(text, /Apr 23, 2026.*Winter break.*Dec 24 – Jan 1\| · \|Every year/)
  assert.match(text, /Add closed days/)
  assert.doesNotMatch(text, /No closed days/)
})

test("without closed days the card says so, and a member who may not change them gets no actions", async () => {
  assert.match(await list([]), /No closed days/)
  const locked = await list([day], true)
  assert.doesNotMatch(locked, /<button/)
})

test("at 100 entries nothing more can be added", async () => {
  assert.doesNotMatch(await list(Array.from({ length: 100 }, () => day)), /Add closed days/)
})

test("the editor opens with the saved range, switch and name", async () => {
  const html = await render(
    h(ClosureEditor, { inbox: inbox([day, winter]), zoneName: "Berlin", at: 1, onClose: () => {} } as never)
  )
  assert.match(html, /value="2026-12-24"/)
  assert.match(html, /value="2027-01-01"/)
  assert.match(html, /value="Winter break"/)
  assert.match(html, /aria-checked="true"/)
})

test("a range is refused by the limits of the API", () => {
  const range = (from: string, to: string, yearly = false) => closureProblem({ from, to, yearly, name: "" })
  assert.equal(range("", "2026-01-01"), "empty")
  assert.equal(range("2026-01-02", "2026-01-01"), "backwards")
  assert.equal(range("2026-01-01", "2027-01-01"), undefined)
  assert.equal(range("2026-01-01", "2027-01-02"), "long")
  assert.equal(range("2026-12-01", "2026-12-31", true), undefined)
  assert.equal(range("2026-12-01", "2027-01-01", true), "yearlyLong")
})

test("rows keep their place in the stored list, also when two are the same", () => {
  const rows = closureRows([winter, day, day])
  assert.deepEqual(
    rows.map((r) => r.at),
    [1, 2, 0]
  )
  assert.equal(new Set(rows.map((r) => r.key)).size, 3)
})
