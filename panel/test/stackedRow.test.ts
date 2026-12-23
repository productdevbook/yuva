import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { ListTable } = await import("@/components/List")

test("on a phone a stacked list row names each figure", async () => {
  const phone = globalThis.matchMedia
  globalThis.matchMedia = ((query: string) => ({
    matches: query.includes("max-width: 639px"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as never
  const columns = [
    { key: "name", head: "Broadcast", width: "1fr", main: true, cell: (r: { name: string }) => r.name },
    { key: "state", head: "Status", width: "1fr", end: true, cell: () => "Sent" },
    { key: "clicks", head: "Clicked", width: "1fr", num: true, cell: () => "0 0%" },
    { key: "when", head: "Date", width: "1fr", cell: () => null },
  ]
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(ListTable as never, { label: "Broadcasts", columns, rows: [{ name: "December update" }], rowKey: () => "b1" })
    )
  const result = await renderComponent(view, { route: "/broadcasts" })
  globalThis.matchMedia = phone
  assert.equal(result.error, undefined)
  const html = result.html.replace(/<!-- -->/g, "")
  assert.match(html, /<span[^>]*>Clicked<\/span><span[^>]*>0 0%<\/span>/)
  assert.doesNotMatch(html, />Date</)
  assert.doesNotMatch(html, />Status</)
})
