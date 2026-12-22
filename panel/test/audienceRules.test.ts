import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Broadcast, BroadcastAudience, BroadcastAudienceRule } from "@/lib/api"

const ws = "ws_1"
answerWith(async () => new Response("", { status: 403 }))

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { audienceInput, conditionValid, ruleValid, valueFor } = await import("@/features/broadcasts/audience")
const { AudienceFields } = await import("@/features/broadcasts/AudienceFields")
const { fixOf } = await import("@/features/broadcasts/review")
const { fromRule, isComplete, toBody, actionTypes } = await import("@/features/settings/rules/draft")

const none: BroadcastAudience = { list_ids: [], conditions: [], rules: [], locales: [] }
const clicked: BroadcastAudienceRule = { type: "clicked", op: "clicked", broadcast_id: "bc_1" }
const tagged: BroadcastAudienceRule = { type: "tag", op: "has", tag_ids: ["tg_1"] }

async function render(rules: BroadcastAudienceRule[], sources: { id: string; name: string; tracked: boolean }[]) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData([...keys.broadcasts(ws), "click-sources", "ib_1"], sources)
  qc.setQueryData(keys.contactTags(ws), [{ id: "tg_1", name: "VIP club", color: "#22c55e", created_at: "" }])
  qc.setQueryData(keys.listPages(ws, "ib_1", false), { pages: [{ items: [] }], pageParams: [undefined] })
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
          h(AudienceFields, { inboxId: "ib_1", value: { ...none, rules }, onChange: () => {} })
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/broadcasts/bc_9" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

test("day operators need a real date or 1 to 3650 days", () => {
  const condition = (op: "before" | "in_last_days", value: string) =>
    conditionValid({ attribute: "renewal", op, value })
  assert.ok(condition("before", "2026-12-22"))
  assert.ok(!condition("before", "2026-13-01"))
  assert.ok(!condition("before", "30"))
  assert.ok(condition("in_last_days", "3650"))
  for (const bad of ["", "0", "3651", "1.5", "2026-12-22"]) assert.ok(!condition("in_last_days", bad))
  assert.equal(valueFor("after", "before", "2026-12-22"), "2026-12-22")
  assert.equal(valueFor("in_last_days", "before", "2026-12-22"), "30")
  assert.equal(valueFor("eq", "in_last_days", "30"), "")
})

test("an unfinished rule is not saved", () => {
  const unfinished: BroadcastAudienceRule[] = [
    { type: "clicked", op: "not_clicked" },
    { type: "tag", op: "has_not", tag_ids: [] },
    { type: "first_seen", op: "after", value: "" },
  ]
  assert.ok(!unfinished.some(ruleValid))
  assert.deepEqual(audienceInput({ ...none, rules: [unfinished[0], clicked, unfinished[1], tagged] }).rules, [
    clicked,
    tagged,
  ])
})

test("a rule problem in the review leads to the row of that rule", async () => {
  const b = { id: "bc_9", inbox_id: "ib_1" } as Broadcast
  const item = (detail?: string) => ({ key: "audience_rules", status: "blocking", detail }) as const
  const detail = "rule 2 (has) names a tag that was deleted: change or remove the rule"
  assert.deepEqual(fixOf(b, item(detail)), { spot: "rule-2" })
  assert.deepEqual(fixOf(b, item()), { spot: "audience" })
  const html = await render(
    [clicked, { type: "tag", op: "has", tag_ids: [] }, tagged],
    [{ id: "bc_1", name: "June news", tracked: true }]
  )
  assert.match(html, /id="broadcast-rule-1"[^>]*aria-label="Rule 1"/)
  assert.match(html, /id="broadcast-rule-2"[^>]*aria-label="Rule 3"/)
  assert.doesNotMatch(html, /broadcast-rule-3/)
  assert.match(html, /June news/)
  assert.match(html, /VIP club/)
})

test("the broadcast picker says why it is empty, and when the picked one is gone", async () => {
  const blank: BroadcastAudienceRule = { type: "clicked", op: "clicked" }
  const untracked = { id: "bc_2", name: "Quiet news", tracked: false }
  const html = await render([blank], [untracked])
  assert.match(html, /was sent with click tracking yet/)
  assert.doesNotMatch(html, /was deleted, or its clicks/)
  assert.match(await render([clicked], [untracked]), /was deleted, or its clicks/)
  assert.doesNotMatch(await render([{ ...clicked, broadcast_id: "bc_2" }], [untracked]), /was deleted, or its clicks/)
})

test("a rule can add and remove people tags, not in a personal mailbox", () => {
  for (const type of ["add_contact_tags", "remove_contact_tags"] as const) {
    assert.ok(actionTypes("message_received", false).includes(type))
    assert.ok(!actionTypes("mail_received", true).includes(type))
    const draft = (tag_ids: string[]) => ({ ...fromRule(null), name: "Tag", actions: [{ id: 1, type, tag_ids }] })
    assert.ok(!isComplete(draft([])))
    assert.ok(isComplete(draft(["tg_1"])))
    assert.deepEqual(toBody(draft(["tg_1"])).actions, [{ type, tag_ids: ["tg_1"] }])
  }
})
