import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import type { ProactiveMessage } from "@/lib/api"

import { answerWith } from "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { ApiError } = await import("@/lib/api")
const { keys } = await import("@/lib/keys")
const { SessionProvider } = await import("@/lib/session")
const { useOrderProactive, useSwitchProactive } = await import("@/features/settings/products/channelQueries")
const { ProactiveFields } = await import("@/features/settings/products/ProactiveDialog")
const { ProactiveMessages } = await import("@/features/settings/products/ProactiveMessages")
const { pagesOf, proactiveChanges, proactiveErrorField, proactiveForm, proactiveInput, proactiveValid } =
  await import("@/features/settings/products/proactiveForm")

const ws = "ws_1"
const channel = { id: "ch_1", inbox_id: "in_1", kind: "chat", name: "Website" }
const key = keys.proactiveMessages(ws, channel.id)
const message = (id: string, more: Partial<ProactiveMessage> = {}): ProactiveMessage => ({
  id,
  name: `Name ${id}`,
  text: "Questions about a plan?",
  translations: { tr: "Sorunuz mu var?" },
  url_patterns: ["/pricing", "/billing/*"],
  delay_seconds: 20,
  business_hours_only: false,
  enabled: true,
  position: 0,
  revision: 1,
  conversations: 3,
  created_at: "2026-12-22T00:00:00Z",
  updated_at: "2026-12-22T00:00:00Z",
  ...more,
})
const stored = message("a")

const client = () =>
  new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } } })

async function render(child: unknown, qc = client(), role = "owner") {
  const membership = { member_id: "mb_1", role, workspace: { id: ws, name: "Test" } }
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
  return html.replace(/<!-- -->/g, "")
}

async function section(list: ProactiveMessage[] | undefined, role?: string, error?: Error) {
  const qc = client()
  if (list) qc.setQueryData(key, list)
  if (error) qc.getQueryCache().build(qc, { queryKey: key }).setState({ status: "error", error })
  const html = await render(h(ProactiveMessages, { channel } as never), qc, role)
  qc.clear()
  return html
}

const button = (html: string, text: string) =>
  html.match(/<button[^>]*>(?:(?!<\/button>).)*<\/button>/gs)?.find((b) => b.includes(text)) ?? ""

test("a row shows its name, pages, delay, switch and the conversations it started", async () => {
  const html = await section([stored, message("b", { enabled: false, delay_seconds: 120 })])
  assert.match(html, /Name a/)
  assert.match(html, /\/pricing, \/billing\/\*/)
  assert.match(html, /Delay: 20 seconds/)
  assert.match(html, /Delay: 2 minutes/)
  assert.match(html, /Conversations started: 3/)
  assert.match(
    html,
    /<[^>]*aria-checked="true"[^>]*aria-label="On: Name a"|<[^>]*aria-label="On: Name a"[^>]*aria-checked="true"/
  )
  assert.match(
    html,
    /<[^>]*aria-checked="false"[^>]*aria-label="On: Name b"|<[^>]*aria-label="On: Name b"[^>]*aria-checked="false"/
  )
  assert.match(html, /aria-label="Move Name a\. Drag, or press Alt with the arrow keys\."/)
})

test("the section says when it is empty, loading or failed", async () => {
  assert.match(await section([]), /No proactive messages yet/)
  const loading = await section(undefined)
  assert.match(loading, /aria-busy/)
  assert.doesNotMatch(loading, /No proactive messages yet|Add a proactive message/)
  assert.match(await section(undefined, "owner", new ApiError(500, {})), /role="alert".*Try again/s)
})

test("at 20 messages adding is off and says why", async () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => message(`m${i}`))
  const [room, full] = [await section(many(19)), await section(many(20))]
  assert.doesNotMatch(button(room, "Add a proactive message"), / disabled=""/)
  assert.doesNotMatch(room, /At most 20 proactive messages/)
  const add = button(full, "Add a proactive message")
  assert.match(add, / disabled=""/)
  const reason = /aria-describedby="([^"]+)"/.exec(add)?.[1]
  assert.ok(full.includes(`<span id="${reason}">At most 20 proactive messages.`))
})

test("agents read the messages and change nothing", async () => {
  const html = await section([stored], "agent")
  assert.match(html, /Name a/)
  assert.doesNotMatch(html, /Add a proactive message|Actions for|Move Name a/)
  assert.match(
    html,
    /<[^>]*aria-label="On: Name a"[^>]*(?:aria-disabled="true"|data-disabled)|<[^>]*(?:aria-disabled="true"|data-disabled)[^>]*aria-label="On: Name a"/
  )
  const fields = await render(h(ProactiveFields, { f: proactiveForm(stored), set: () => {}, disabled: true } as never))
  for (const id of ["name", "text", "text-tr", "pages", "delay"])
    assert.match(fields.match(new RegExp(`<[^>]* id="proactive-${id}"[^>]*>`))?.[0] ?? "", / disabled=""/)
  assert.doesNotMatch(fields, /Add a language|Remove Turkish/)
})

test("pages are paths, one per line", () => {
  assert.deepEqual(pagesOf(" /pricing \n\n/pricing\n/a,b/*"), { pages: ["/pricing", "/a,b/*"], bad: [] })
  assert.deepEqual(pagesOf("pricing\n/a?b\n/a#b\nhttps://www.example.com/").bad, [
    "pricing",
    "/a?b",
    "/a#b",
    "https://www.example.com/",
  ])
})

test("a message is ready once every field is within its limits", () => {
  const ready = (draft: object) => proactiveValid({ ...proactiveForm(stored), ...draft })
  assert.equal(ready({}), true)
  assert.equal(proactiveValid(proactiveForm()), false)
  for (const bad of [
    { name: " " },
    { text: "" },
    { translations: { tr: " " } },
    { pages: "" },
    { pages: Array.from({ length: 11 }, (_, i) => `/${i}`).join("\n") },
    { delay: "" },
    { delay: "1.5" },
    { delay: "3601" },
  ])
    assert.equal(ready(bad), false, JSON.stringify(bad))
  assert.equal(ready({ delay: "3600" }), true)
})

test("an edit sends only what changed, so another member's change is kept", () => {
  const sent = (draft: object) => proactiveChanges({ ...proactiveForm(stored), ...draft }, stored)
  assert.deepEqual(sent({}), {})
  assert.deepEqual(sent({ name: " Plans " }), { name: "Plans" })
  assert.deepEqual(sent({ translations: {}, hoursOnly: true }), { translations: {}, business_hours_only: true })
  assert.deepEqual(proactiveInput({ ...proactiveForm(), name: "A", text: "B", pages: "/" }), {
    name: "A",
    text: "B",
    translations: {},
    url_patterns: ["/"],
    delay_seconds: 0,
    business_hours_only: false,
    enabled: true,
  })
})

test("a refused value shows the server's words at its field", async () => {
  const field = (detail: string) => proactiveErrorField(new ApiError(400, { code: "validation_failed", detail }))
  assert.equal(field("url_patterns must list 1 to 10 paths such as /pricing or /billing/*"), "url_patterns")
  assert.equal(field("translations has at most 50 languages"), null)
  const detail = "translations.tr must be plain text"
  assert.equal(field(detail), "translations.tr")
  const html = await render(
    h(ProactiveFields, { f: proactiveForm(stored), set: () => {}, refused: field(detail), detail } as never)
  )
  assert.equal(html.match(/role="alert"/g)?.length, 1)
  assert.ok(html.indexOf(detail) > html.indexOf('id="proactive-text-tr"'))
})

async function changing(answer: () => Response) {
  const qc = client()
  qc.setQueryData(key, [stored, message("b"), message("c")])
  const sent: { url: string; body: unknown }[] = []
  answerWith(async (request) => {
    sent.push({ url: `${request.method} ${new URL(request.url).pathname}`, body: await request.json() })
    return answer()
  })
  let hooks!: { order: ReturnType<typeof useOrderProactive>; flip: ReturnType<typeof useSwitchProactive> }
  await render(
    h(() => {
      hooks = { order: useOrderProactive(channel.id), flip: useSwitchProactive(channel.id) }
      return null
    }),
    qc
  )
  const list = () => qc.getQueryData<ProactiveMessage[]>(key)!
  return {
    qc,
    sent,
    ...hooks,
    ids: () =>
      list()
        .map((m) => m.id)
        .join(""),
    on: () => list().map((m) => m.enabled),
  }
}

test("a new order shows at once and goes out whole", async () => {
  const c = await changing(() => Response.json({ items: [] }))
  const done = c.order.mutateAsync(["b", "a", "c"])
  await Promise.resolve()
  await new Promise((r) => setTimeout(r))
  assert.equal(c.ids(), "bac")
  await done
  assert.deepEqual(c.sent, [{ url: "PUT /v1/channels/ch_1/proactive-messages/order", body: { ids: ["b", "a", "c"] } }])
  c.qc.clear()
})

test("a refused order or switch goes back to what is stored", async () => {
  const c = await changing(() => Response.json({ code: "forbidden" }, { status: 403 }))
  await assert.rejects(c.order.mutateAsync(["c", "b", "a"]))
  assert.equal(c.ids(), "abc")
  await assert.rejects(c.flip.mutateAsync({ id: "b", enabled: false }))
  assert.deepEqual(c.on(), [true, true, true])
  assert.equal(c.sent[1]!.url, "PATCH /v1/channels/ch_1/proactive-messages/b")
  assert.deepEqual(c.sent[1]!.body, { enabled: false })
  c.qc.clear()
})
