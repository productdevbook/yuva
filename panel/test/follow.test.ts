import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { keys } = await import("@/lib/keys")
const { applyEvent } = await import("@/lib/live")
const { SessionProvider } = await import("@/lib/session")
const { CurrentContext } = await import("@/features/conversation/current")
const { Followers } = await import("@/features/conversation/details/Followers")
const { setFollow } = await import("@/features/conversation/follow")
const { useFeedHref } = await import("@/features/notifications/feedText")

const ws = "ws_1"
const live = { ws, memberId: "mb_1" }
const membership = { member_id: "mb_1", role: "agent", workspace: { id: ws, name: "Test" } }

function client(followers: string[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.conversation(ws, "cv_1"), { id: "cv_1", follower_ids: followers })
  const read = () => qc.getQueryData<{ follower_ids: string[] }>(keys.conversation(ws, "cv_1"))?.follower_ids
  return { qc, read }
}

async function render(qc: InstanceType<typeof QueryClient>, child: unknown) {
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
  const { error, html } = await renderComponent(view, { route: "/inbox" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<[^>]*>/g, "|")
}

test("following shows at once and calls the endpoint of its direction", async () => {
  const calls: string[] = []
  answerWith(async (request) => {
    calls.push(`${request.method} ${new URL(request.url).pathname}`)
    return new Response(null, { status: 204 })
  })
  const { qc, read } = client(["mb_2"])
  const follow = setFollow(qc, live, "cv_1", true)
  assert.deepEqual(read(), ["mb_2", "mb_1"])
  await follow
  await setFollow(qc, live, "cv_1", false)
  assert.deepEqual(read(), ["mb_2"])
  assert.deepEqual(calls, ["PUT /v1/conversations/cv_1/follow", "DELETE /v1/conversations/cv_1/follow"])
  qc.clear()
})

test("a refused toggle goes back to what it was and reports the refusal", async () => {
  answerWith(async () => Response.json({ code: "not_found" }, { status: 404 }))
  for (const on of [true, false]) {
    const before = on ? ["mb_2"] : ["mb_2", "mb_1"]
    const { qc, read } = client(before)
    await assert.rejects(setFollow(qc, live, "cv_1", on), { status: 404 })
    assert.deepEqual(read(), before)
    qc.clear()
  }
})

test("the details list the followers by name, or say there are none", async () => {
  const section = (ids: string[]) => {
    const { qc } = client(ids)
    qc.setQueryData(["ws", ws, "members"], [{ id: "mb_2", name: "Ana Su", email: "ana@example.com" }])
    return render(qc, h(CurrentContext, { value: { c: { follower_ids: ids } } as never }, h(Followers)))
  }
  assert.match(await section(["mb_2", "mb_1"]), /Ana Su.*You/)
  assert.match(await section([]), /Nobody follows this conversation/)
})

test("a feed item opens its conversation, an undelivered reply at the message", async () => {
  const Href = ({ event }: { event: string }) =>
    h("p", null, useFeedHref()({ event, conversation: { id: "cv_1" }, message_id: "ms_1" } as never))
  const link = (event: string) => render(client([]).qc, h(Href, { event }))
  assert.match(await link("reply_failed"), /\|\/inbox\/cv_1\?m=ms_1\|/)
  for (const event of ["snooze_returned", "followed_activity", "assigned_to_my_team", "rated_bad"])
    assert.match(await link(event), /\|\/inbox\/cv_1\|/)
})

test("the snooze mark leaves the list when an update no longer carries it", () => {
  const { qc } = client([])
  const at = "2026-12-01T10:00:00Z"
  const c = { id: "cv_1", status: "open", spam: false, labels: [], last_activity_at: at, updated_at: at }
  const key = keys.conversations(ws, { sort: "waiting" })
  qc.setQueryData(key, { pages: [{ items: [{ ...c, snooze_returned_at: at }] }], pageParams: [undefined] })
  applyEvent(qc, live, { type: "conversation.updated", data: c as never })
  const list = qc.getQueryData<{ pages: { items: { snooze_returned_at?: string }[] }[] }>(key)
  assert.equal(list?.pages[0].items[0].snooze_returned_at, undefined)
  qc.clear()
})
