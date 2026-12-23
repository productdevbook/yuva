import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { HelpTop } = await import("@/features/help/HelpTop")

const article = (id: string, views: number, up: number, down: number, conversations: number, sent: number) => ({
  article_id: id,
  number: 1,
  title: id,
  views,
  helpful_up: up,
  helpful_down: down,
  conversations,
  comments: 0,
  sent,
})

test("the help center shows what readers did in the chosen range", async () => {
  const center = { id: "c1", default_locale: "en", counts: { articles: 2, collections: 0 } }
  const report = {
    days: 7,
    views: 1234,
    searches: 40,
    no_result_searches: 3,
    clicks: 0,
    comments: 0,
    top_articles: [article("a", 1000, 3, 1, 6, 2), article("b", 234, 0, 0, 1, 5)],
    no_result_queries: [],
    most_down: [],
  }
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(HelpTop as never, { center, report, loading: false, days: 7, onDays: () => {} })
    )
  const result = await renderComponent(view, { route: "/knowledge?days=7" })
  assert.equal(result.error, undefined)
  const html = result.html.replace(/<!-- -->/g, "")
  assert.match(html, /What readers did/)
  const tile = (label: string, value: string) => new RegExp(`${label}</dt><dd[^>]*>${value}</dd>`)
  assert.match(html, tile("article reads", "1,234"))
  assert.match(html, tile("found it helpful, 4 votes", "75%"))
  assert.match(html, tile("searches, 3 without a result", "40"))
  assert.match(html, tile("reads that became a conversation", "7"))
  assert.match(html, tile("times sent in a chat", "7"))
  assert.match(html, /aria-pressed="true"[^>]*>7 days</)
})
