import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { HourCell } from "@/features/reports/hours"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { hourGrid, stepIn } = await import("@/features/reports/hours")
const { HoursCard } = await import("@/features/reports/HoursCard")
const { useReportHours } = await import("@/features/reports/data")

const ws = "ws_1"
const from = "2026-11-01"
const to = "2026-11-30"

const cellsWith = (...changed: Partial<HourCell>[]): HourCell[] =>
  Array.from({ length: 168 }, (_, i) => {
    const cell = { weekday: Math.floor(i / 24) + 1, hour: i % 24, opened: 0, first_replies: 0 }
    return { ...cell, ...changed.find((c) => c.weekday === cell.weekday && c.hour === cell.hour) }
  })

const busy = cellsWith(
  { weekday: 1, hour: 9, opened: 10, first_replies: 4, first_reply_median_seconds: 600 },
  { weekday: 3, hour: 14, opened: 1 },
  { weekday: 7, hour: 23, opened: 5, first_replies: 1, first_reply_median_seconds: 7200 }
)

const opened = (c: HourCell) => c.opened || undefined

test("the grid has seven rows of 24 hours from the week start", () => {
  const days = (start: "monday" | "saturday" | "sunday") => hourGrid(busy, start, opened).rows.map((r) => r.weekday)
  assert.deepEqual(days("monday"), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(days("sunday"), [7, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(days("saturday"), [6, 7, 1, 2, 3, 4, 5])
  for (const row of hourGrid(busy.toReversed(), "sunday", opened).rows) {
    assert.deepEqual(
      row.cells.map((c) => c.hour),
      Array.from({ length: 24 }, (_, i) => i)
    )
    assert.ok(row.cells.every((c) => c.weekday === row.weekday))
  }
})

test("a cell's step follows its share of the largest value, and only an unmeasured one has none", () => {
  const { rows, max } = hourGrid(busy, "monday", opened)
  assert.equal(max, 10)
  assert.equal(rows[0]!.cells[9]!.level, 5)
  assert.equal(rows[2]!.cells[14]!.level, 1)
  assert.equal(rows[6]!.cells[23]!.level, 3)
  assert.equal(rows[1]!.cells[0]!.level, 0)
  const instant = cellsWith({ weekday: 2, hour: 1, first_replies: 1, first_reply_median_seconds: 0 })
  const first = hourGrid(instant, "monday", (c) => c.first_reply_median_seconds)
  assert.equal(first.measured, true)
  assert.equal(first.rows[1]!.cells[1]!.level, 1)
  assert.equal(hourGrid(cellsWith(), "monday", opened).measured, false)
})

test("arrow keys stay in the grid and follow the reading direction", () => {
  assert.deepEqual(stepIn({ row: 0, hour: 0 }, "ArrowUp", false), { row: 0, hour: 0 })
  assert.deepEqual(stepIn({ row: 6, hour: 23 }, "ArrowRight", false), { row: 6, hour: 23 })
  assert.deepEqual(stepIn({ row: 2, hour: 5 }, "ArrowRight", true), { row: 2, hour: 4 })
  assert.deepEqual(stepIn({ row: 2, hour: 5 }, "End", true), { row: 2, hour: 23 })
  assert.equal(stepIn({ row: 2, hour: 5 }, "Tab", false), undefined)
})

const membership = {
  member_id: "mb_1",
  role: "agent",
  workspace: { id: ws, name: "Test", timezone: "Europe/Istanbul", week_start: "sunday" },
}

async function render(Child: () => React.ReactNode, cells?: HourCell[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const query = {
    from,
    to,
    timezone: "Europe/Istanbul",
    product_inbox_id: undefined,
    channel_kind: "chat",
    label_id: undefined,
    team_id: "tm_1",
    member_id: undefined,
    origin: undefined,
  }
  const sum = (cells ?? []).reduce((n, c) => n + c.opened, 0)
  if (cells) qc.setQueryData([...keys.stats(ws), "report-hours", query], { from, to, opened: sum, cells })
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
          h(Child)
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/reports" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

const query = { from, to, granularity: "day", channel_kind: "chat", label_id: "", team_id: "tm_1" } as const

const card = (cells?: HourCell[], hours = "") =>
  render(
    () =>
      h(HoursCard, {
        period: { get: (key: string) => (key === "hours" ? hours : ""), set: () => {}, query, valid: true } as never,
      }),
    cells
  )

const labels = (html: string) => [...html.matchAll(/<button[^>]*data-cell[^>]*>/g)].map(([tag]) => tag)

test("every cell says its weekday, hour and value, and one of them takes the tab stop", async () => {
  const cells = labels(await card(busy))
  assert.equal(cells.length, 168)
  assert.match(cells[23]!, /aria-label="Sunday[^"]*11:00 PM · 5 conversations"/)
  assert.match(cells[24 + 9]!, /aria-label="Monday[^"]*09:00 AM · 10 conversations"/)
  assert.equal(cells.filter((tag) => tag.includes('tabindex="0"')).length, 1)
})

test("first reply shows the median with the conversations behind it", async () => {
  const cells = labels(await card(busy, "first"))
  assert.match(cells[24 + 9]!, /· 10m · 4 conversations"/)
  assert.match(cells[24 * 3 + 14]!, /· None"/)
})

test("the card has a loading and an empty state, and nothing to download then", async () => {
  for (const [html, text] of [
    [await card(), /data-slot="skeleton"/],
    [await card(cellsWith()), /No conversations in this period/],
  ] as const) {
    assert.match(html, text)
    assert.equal(labels(html).length, 0)
    assert.match(html, /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Download CSV/)
  }
  assert.match(await card(cellsWith({ weekday: 1, hour: 1, opened: 2 }), "first"), /Nothing was measured/)
})

test("the period and the filters reach the API, the split does not", async () => {
  let asked: URLSearchParams | undefined
  answerWith(async (request) => {
    asked = new URL(request.url).searchParams
    return Response.json({ from, to, timezone: "Europe/Istanbul", opened: 0, cells: cellsWith() })
  })
  let refetch: (() => Promise<unknown>) | undefined
  await render(() => {
    refetch = useReportHours(query).refetch
    return null
  })
  await refetch!()
  assert.deepEqual(Object.fromEntries(asked!), {
    from,
    to,
    timezone: "Europe/Istanbul",
    channel_kind: "chat",
    team_id: "tm_1",
  })
})
