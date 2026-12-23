import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { i18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { SummaryFigures } = await import("@/features/reports/summary/Figures")

test("summary figures compare with the previous period", async () => {
  const s = {
    now: { opened: 30, first_reply_median_seconds: 600, first_reply_p90_seconds: 3600 },
    before: { opened: 20, first_reply_median_seconds: 1200 },
    report: { data: { series: [] } },
    properties: [],
  }
  const period = {
    range: { from: "2026-11-24", to: "2026-12-23" },
    query: { granularity: "day" },
    get: () => "",
    set: () => {},
  }
  i18n.loadAndActivate({ locale: "en", messages: {} })
  const view = () => h(I18nProvider, { i18n }, h(SummaryFigures as never, { s, period }))
  const result = await renderComponent(view, { route: "/insights" })
  assert.equal(result.error, undefined)
  const html = result.html.replace(/<!-- -->/g, "")
  assert.match(html, /text-good[^>]*>.*?50%/s)
  assert.match(html, /First reply, median.*?text-good[^>]*>.*?50%/s)
  assert.match(html, /20m in the previous 30 days/)
  assert.match(html, /slowest 10%/)
})
