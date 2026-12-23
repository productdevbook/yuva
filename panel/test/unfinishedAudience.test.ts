import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Broadcast, BroadcastAudience } from "@/lib/api"

const ws = "ws_1"
answerWith(async () => new Response("", { status: 403 }))

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { keys } = await import("@/lib/keys")
const { DraftPage } = await import("@/features/broadcasts/DraftPage")
const { ActionProblem } = await import("@/features/broadcasts/ActionProblem")
const { ApiError } = await import("@/lib/api")
const { SavedList } = await import("@/features/broadcasts/SavedAudiences")

const none: BroadcastAudience = { list_ids: ["ls_1"], conditions: [], rules: [], locales: [] }

async function render(node: unknown, route = "/broadcasts/bc_1") {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "inboxes"], [])
  qc.setQueryData(keys.contactTags(ws), [{ id: "tg_1", name: "VIP club", color: "#22c55e", created_at: "" }])
  qc.setQueryData([...keys.broadcasts(ws), "click-sources", "ib_1"], [])
  qc.setQueryData(
    [...keys.broadcasts(ws), "saved-audiences", "ib_1"],
    [
      { id: "au_1", inbox_id: "ib_1", name: "Newsletter readers", audience: none },
      { id: "au_2", inbox_id: "ib_1", name: "Active people", audience: { ...none, list_ids: [] } },
    ]
  )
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
          node as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "")
}

const buttons = (html: string, label: string) =>
  [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)]
    .filter((m) => m[2].replace(/<[^>]*>/g, "").trim() === label)
    .map((m) => / disabled(=|\s|$)/.test(m[1]))

const page = (audience: BroadcastAudience, more: Partial<Broadcast> = {}, onDone?: () => void) => {
  const b = {
    id: "bc_1",
    inbox_id: "ib_1",
    name: "News",
    kind: "one_off",
    state: "draft",
    subject: "Hello",
    preheader: "",
    click_tracking: false,
    utm: false,
    utm_campaign: "",
    timezone: "UTC",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    translations: {},
    audience,
    counts: {},
    ...more,
  } as Broadcast
  return render(h(DraftPage, { b, readOnly: false, onDone }), "/broadcasts/bc_1?edit=1")
}

const unfinished: [string, BroadcastAudience][] = [
  ["a condition without a value", { ...none, conditions: [{ attribute: "plan", op: "eq", value: "" }] }],
  ["a rule without a tag", { ...none, rules: [{ type: "tag", op: "has", tag_ids: [] }] }],
]

for (const [what, audience] of unfinished)
  test(`${what} keeps the draft from being reviewed or saved as an audience, and says why`, async () => {
    const html = await page(audience)
    assert.deepEqual(buttons(html, "Send"), [true])
    assert.deepEqual(buttons(html, "Save this audience"), [true])
    assert.match(html, /A condition or rule is not complete/)
    assert.match(html, /data-incomplete="true"[\s\S]*Not complete yet/)
  })

test("a complete audience can be reviewed and saved", async () => {
  const html = await page({ ...none, conditions: [{ attribute: "plan", op: "eq", value: "pro" }] })
  assert.deepEqual(buttons(html, "Send"), [false])
  assert.deepEqual(buttons(html, "Save this audience"), [false])
  assert.doesNotMatch(html, /not complete/i)
})

test("a paused triggered e-mail with an unfinished rule cannot be left for resuming", async () => {
  const paused: Partial<Broadcast> = {
    kind: "triggered",
    state: "paused",
    trigger: { event: "contact_identified", basis: "service", delay_minutes: 0 } as Broadcast["trigger"],
  }
  const audience = { ...none, list_ids: [] }
  assert.deepEqual(buttons(await page({ ...audience, rules: unfinished[1][1].rules }, paused, () => {}), "Done"), [
    true,
  ])
  assert.deepEqual(buttons(await page(audience, paused, () => {}), "Done"), [false])
})

test("an e-mail without lists does not take a saved audience that has them, and says why", async () => {
  const list = (noLists: boolean) => render(h(SavedList, { inboxId: "ib_1", noLists, onUse: () => {} }))
  const html = await list(true)
  assert.deepEqual(buttons(html, "Use"), [true, false])
  assert.equal(html.match(/Its lists would be lost/g)?.length, 1)
  const open = await list(false)
  assert.deepEqual(buttons(open, "Use"), [false, false])
  assert.doesNotMatch(open, /Its lists would be lost/)
})

const goneTag: BroadcastAudience = {
  ...none,
  rules: [
    { type: "last_active", op: "in_last_days", value: "30" },
    { type: "tag", op: "has", tag_ids: ["tg_1", "tg_gone"] },
  ],
}

test("a deleted tag is named by its rule and can be removed, and nothing is sent or saved until then", async () => {
  const html = await page(goneTag)
  assert.match(html, /Rule 2: People tags[^<]*VIP club, Unknown/)
  assert.doesNotMatch(html, /Rule 1: /)
  assert.match(html, /data-gone-tag="true"[\s\S]*Remove deleted tags/)
  assert.deepEqual(buttons(html, "Send"), [true])
  assert.deepEqual(buttons(html, "Save this audience"), [true])
  assert.doesNotMatch(html, /Draft saved/)
  const known = await page({ ...none, rules: [{ type: "tag", op: "has", tag_ids: ["tg_1"] }] })
  assert.doesNotMatch(known, /Remove deleted tags|was deleted/)
  assert.deepEqual(buttons(known, "Save this audience"), [false])
})

test("a refused resume names the rule and says where to change it", async () => {
  const refused = (kind: Broadcast["kind"], problem: object) =>
    render(
      h(ActionProblem, {
        b: { id: "bc_1", inbox_id: "ib_1", kind, state: "paused", audience: goneTag, counts: {} } as Broadcast,
        error: new ApiError(409, { code: "review_failed", ...problem } as never),
      })
    )
  const items = [
    {
      key: "audience_rules",
      status: "blocking",
      detail: "rule 2 (has) names a tag that was deleted: change or remove the rule",
    },
  ]
  const oneOff = await refused("one_off", { items })
  assert.match(oneOff, /Rule 2: People tags[^<]*VIP club, Unknown/)
  assert.match(oneOff, /Duplicate this broadcast, change the rule in the copy/)
  assert.doesNotMatch(oneOff, /red items/)
  const triggered = await refused("triggered", { items })
  assert.match(triggered, /Choose Edit, change or remove the rule/)
  assert.doesNotMatch(triggered, /Duplicate this broadcast/)
  assert.match(await refused("one_off", {}), /role="alert"/)
})
