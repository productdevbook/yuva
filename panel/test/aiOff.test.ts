import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import type { AutomationTrigger, WebhookEventType } from "@/lib/api"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { ApiError } = await import("@/lib/api")
const { keys } = await import("@/lib/keys")
const { SessionProvider } = await import("@/lib/session")
const { usePlaces } = await import("@/app/places")
const { SupportTabs } = await import("@/features/reports/SupportTabs")
const { WebhookEvents } = await import("@/features/settings/connections/WebhookEvents")
const { WhenFields } = await import("@/features/settings/rules/RuleParts")
const { useSettingsAreas } = await import("@/features/settings/pages")

const ws = "ws_1"

function Links() {
  const pages = [...usePlaces().flatMap((p) => p.pages), ...useSettingsAreas().flatMap((a) => a.parts)]
  return h("p", null, pages.map((p) => p.to).join(" "))
}

async function render(status: number, element: React.ReactElement) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.inboxes(ws), [])
  const error = new ApiError(status, {})
  qc.getQueryCache()
    .build(qc, { queryKey: keys.ai(ws) })
    .setState({ status: "error", error, errorUpdateCount: 1, fetchStatus: "idle" })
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
          element as never
        )
      )
    )
  const result = await renderComponent(view, { route: "/reports" })
  qc.clear()
  assert.equal(result.error, undefined)
  return result.html.replace(/<!-- -->/g, "")
}

test("where the server has the AI agent off, no menu, search, rule or webhook offers it", async () => {
  const links = h(Links)
  const nav = h(SupportTabs, { current: "overview" })
  const rule = (trigger: AutomationTrigger) =>
    h(WhenFields as never, { draft: { trigger, inboxId: "", idle: "" }, set: () => {}, onInbox: () => {} })
  const events = (value: WebhookEventType[]) =>
    h(WebhookEvents, { value, notes: false, onChange: () => {}, onNotes: () => {} })
  const handover = "conversation.ai_handed_over"
  const text = /The AI agent handed a conversation over/

  assert.match(await render(404, links), /\/reports\/ratings/)
  assert.doesNotMatch(await render(404, links), /\/(reports|settings)\/ai/)
  assert.match(await render(404, nav), /Satisfaction/)
  assert.doesNotMatch(await render(404, nav), /AI agent/)
  assert.doesNotMatch(await render(404, rule("message_received")), text)
  assert.match(await render(404, rule("ai_handed_over")), text)
  assert.doesNotMatch(await render(404, events(["conversation.created"])), text)
  assert.match(await render(404, events([handover])), text)

  assert.match(await render(500, links), /\/reports\/ai .*\/settings\/ai/)
  assert.match(await render(500, nav), /AI agent/)
  assert.match(await render(500, rule("message_received")), text)
  assert.match(await render(500, events(["conversation.created"])), text)
})
