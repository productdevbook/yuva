import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { ApiError } = await import("@/lib/api")
const { SessionProvider } = await import("@/lib/session")
const { NotifyFields } = await import("@/features/settings/inbox/policyForm")
const { fromRule, toBody } = await import("@/features/settings/rules/draft")
const { useRuleError } = await import("@/features/settings/rules/ruleError")
const { ConditionFields } = await import("@/features/settings/rules/RuleParts")

const ws = "ws_1"
const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }

async function render(child: unknown, members: unknown[] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(["ws", ws, "members"], members)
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
  qc.clear()
  assert.equal(error, undefined)
  return html
}

const draft = fromRule({
  name: "VIP",
  trigger: "message_received",
  conditions: [
    { field: "body", operator: "contains", value: "refund" },
    { field: "contact_email", operator: "equals", value: "a b" },
  ],
  actions: [{ type: "archive" }],
} as never)

function Refused({ detail }: { detail: string }) {
  const failed = { error: new ApiError(400, { code: "validation_failed", detail }), isError: true, reset: () => {} }
  const { issue, error } = useRuleError(failed)
  return h(
    "div",
    null,
    h(ConditionFields, { draft, set: () => {}, inbox: undefined, issue }),
    h("footer", null, String(error))
  )
}

test("a refused contact e-mail is explained at its own condition", async () => {
  const html = await render(h(Refused, { detail: "conditions[1].value of contact_email has no spaces or commas" }))
  const [first, second] = html.split("</li>")
  assert.doesNotMatch(first!, /aria-invalid="true"|role="alert"/)
  assert.match(second!, /aria-invalid="true"/)
  assert.match(second!, /role="alert"[^>]*>Write it without spaces or commas\./)
  assert.match(html, /<footer>Check the fields above\.<\/footer>/)
})

test("another refused condition carries the server's words, and an error of no condition stays in the foot", async () => {
  const label = await render(h(Refused, { detail: "conditions[0].values names a label that does not exist" }))
  assert.match(label.split("</li>")[0]!, /role="alert"[^>]*>values names a label that does not exist/)
  const actions = await render(h(Refused, { detail: "a rule has 1 to 10 actions" }))
  assert.doesNotMatch(actions, /role="alert"/)
  assert.match(actions, /<footer>a rule has 1 to 10 actions<\/footer>/)
})

test("the contact e-mail condition is sent with its operator and value", () => {
  assert.deepEqual(toBody(draft).conditions?.[1], { field: "contact_email", operator: "equals", value: "a b" })
})

test("the SLA recipients list the members and say who hears when nobody is picked", async () => {
  const members = [
    { id: "mb_1", name: "Ana Su", email: "ana@example.com" },
    { id: "mb_2", name: "", email: "bo@example.com" },
  ]
  const fields = (value: string[]) =>
    render(h(NotifyFields, { label: "Notify when unassigned", value, onChange: () => {} }), members)
  const empty = await fields([])
  assert.match(empty, /Ana Su/)
  assert.match(empty, />bo</)
  assert.match(empty, /With nobody picked, everyone with access to the inbox is notified\./)
  assert.doesNotMatch(await fields(["mb_2"]), /With nobody picked/)
  assert.match(await fields(Array.from({ length: 51 }, (_, n) => `mb_${n}`)), /role="alert"[^>]*>At most 50 members/)
})
