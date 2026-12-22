import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Broadcast } from "@/lib/api"

const ws = "ws_1"
const requests: URL[] = []
const sent: string[] = []
let patched = 200
answerWith(async (request) => {
  requests.push(new URL(request.url))
  sent.push(request.method)
  if (request.method === "PATCH" && patched === 200) return Response.json(b)
  return new Response("", { status: request.method === "PATCH" ? patched : 403 })
})

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { downloadRecipients } = await import("@/features/broadcasts/broadcastQueries")
const { useDuplication } = await import("@/features/broadcasts/useDuplication")
const { useDraftSave } = await import("@/features/broadcasts/draft")

const b = { id: "bc_1" } as Broadcast

type Kept = { auto: ReturnType<typeof useDraftSave>; duplicate: () => void }

async function actionsFor(role: string, mode: string, keep?: (kept: Kept) => void) {
  const membership = { member_id: "mb_1", role, workspace: { id: ws, name: "Test", broadcasts: { mode } } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  const Actions = () => {
    const auto = useDraftSave(b.id)
    const actions = useDuplication(b, auto.flush)
    keep?.({ auto, duplicate: () => actions[0].run() })
    return h("p", null, actions.map((a) => a.label).join())
  }
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, h(Actions))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/broadcasts" })
  qc.clear()
  assert.equal(error, undefined)
  return html
}

test("the recipients download asks for the filters of the list", async () => {
  await assert.rejects(downloadRecipients("bc_1", "bounced", "ada", false, "tr"))
  await assert.rejects(downloadRecipients("bc_1", "", "", true, ""))
  const [filtered, replied] = requests.splice(0)
  assert.equal(filtered.pathname, "/v1/broadcasts/bc_1/deliveries/export")
  assert.deepEqual(Object.fromEntries(filtered.searchParams), { state: "bounced", q: "ada", locale: "tr" })
  assert.equal(replied.search, "?replied=true")
})

test("whoever may create a broadcast may duplicate one", async () => {
  assert.match(await actionsFor("admin", "on"), /Duplicate/)
  assert.doesNotMatch(await actionsFor("agent", "on"), /Duplicate/)
  assert.doesNotMatch(await actionsFor("owner", "off"), /Duplicate/)
})

test("a duplicate waits for the draft's changes and is not made when saving them fails", async () => {
  let kept!: Kept
  await actionsFor("admin", "on", (k) => (kept = k))
  const { auto, duplicate } = kept
  const press = async () => {
    sent.length = 0
    duplicate()
    duplicate()
    await new Promise((done) => setTimeout(done, 50))
    return sent.join()
  }
  patched = 500
  auto.save({ subject: "New" })
  assert.equal(await press(), "PATCH")
  assert.equal(await press(), "")
  patched = 200
  auto.save({ subject: "Newer" })
  assert.equal(await press(), "PATCH,POST")
  assert.equal(await press(), "POST")
})
