import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const ws = "ws_1"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider, QueryObserver } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { CurrentContext } = await import("@/features/conversation/current")
const { ReadArticle } = await import("@/features/conversation/details/ReadArticle")

const center = { id: "hc_1", inbox_id: "ib_1", default_locale: "en" }
const text = (locale: string, title: string, published?: string) => ({
  locale,
  title,
  published: published && { title: published },
})
const article = (translations: object[]) => ({ id: "ar_1", center_id: "hc_1", translations })
const both = article([text("tr", "Notlar", "Notlar"), text("en", "New draft title", "Export your notes")])

async function render(seed: { id?: string; centers?: object[]; article?: object; gone?: boolean }) {
  const membership = { member_id: "mb_1", role: "agent", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  if (seed.centers) qc.setQueryData(keys.helpCenters(ws), seed.centers)
  const queryKey = keys.helpArticle(ws, "hc_1", "ar_1")
  if (seed.article) qc.setQueryData(queryKey, seed.article)
  if (seed.gone)
    await new QueryObserver(qc, { queryKey, queryFn: () => Promise.reject(new Error("404")), retry: false }).refetch()
  const current = { c: { inbox_id: "ib_1", help_article_id: seed.id } }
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
          h(CurrentContext.Provider, { value: current as never }, h(ReadArticle)) as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/inbox/cv_1" })
  const asked = qc.getQueryCache().getAll().length
  qc.clear()
  assert.equal(error, undefined)
  return { html, asked }
}

test("the details name the article read before writing by its published title and link to it", async () => {
  const { html } = await render({ id: "ar_1", centers: [center], article: both })
  assert.match(html, /href="\/knowledge\/hc_1\/articles\/ar_1\?locale=en"[^>]*>Export your notes</)
  assert.doesNotMatch(html, /New draft title/)
})

test("an article published only in another language than the center's keeps that title", async () => {
  const shown = article([text("en", "Unfinished"), text("tr", "Notlar", "Notlar")])
  const { html } = await render({ id: "ar_1", centers: [center], article: shown })
  assert.match(html, /\?locale=tr"[^>]*>Notlar</)
})

test("nothing shows without a readable center or when the article is gone", async () => {
  assert.doesNotMatch((await render({ id: "ar_1", centers: [] })).html, /Read before writing/)
  assert.doesNotMatch((await render({ id: "ar_1", centers: [center] })).html, /Read before writing/)
  const gone = await render({ id: "ar_1", centers: [center], article: both, gone: true })
  assert.doesNotMatch(gone.html, /Read before writing/)
})

test("a conversation without an article asks for nothing", async () => {
  const { html, asked } = await render({})
  assert.doesNotMatch(html, /Read before writing/)
  assert.equal(asked, 0)
})
