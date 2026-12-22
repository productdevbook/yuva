import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { AUDIT_GROUPS, useAuditSentence } = await import("@/features/settings/workspace/auditSentence")

const ws = "ws_1"
const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }

test("a disabled webhook is a sentence with its host and reason, in the webhooks group", async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  const entry = {
    action: "webhook.disabled",
    target: { type: "webhook", id: "wh_1" },
    details: { host: "hooks.example.com", reason: "The endpoint answered 410 Gone." },
  }
  const Sentence = () => useAuditSentence()(entry as never)
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: qc },
        h(SessionProvider as never, { me: { memberships: [membership] }, membership, onSwitch: () => {} }, h(Sentence))
      )
    )
  const { error, html } = await renderComponent(view, { route: "/settings/audit-log" })
  qc.clear()
  assert.equal(error, undefined)
  assert.match(html, /Disabled the webhook to hooks\.example\.com: The endpoint answered 410 Gone\./)
  assert.ok(AUDIT_GROUPS.webhooks.includes("webhook.disabled"))
})
