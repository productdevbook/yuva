import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h, Fragment } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { keys } = await import("@/lib/keys")
const { SessionProvider } = await import("@/lib/session")
const { ChatCards } = await import("@/features/settings/products/ChatTab")
const { draftOf } = await import("@/features/settings/products/draft")
const { LanguageCard, NameCard, UsageCard } = await import("@/features/settings/products/GeneralCards")
const { HoursCards } = await import("@/features/settings/products/HoursTab")
const { AssignmentCard } = await import("@/features/settings/products/ProductMembers")
const { SenderCards } = await import("@/features/settings/products/SenderTab")
const workspaceCards = await import("@/features/settings/workspace/WorkspaceCards")

const ws = "ws_1"
const inbox = {
  id: "in_1",
  name: "Acme",
  slug: "acme-desk",
  description: "Orders and invoices",
  languages: ["en", "tr"],
  purpose: "support",
  product_inbox_id: null,
  default_locale: "en",
  branding: { color: "#123456", greeting: "Hello there", greeting_translations: { tr: "Merhaba" } },
  mode: "async",
  expected_reply_minutes: 60,
  ask_for_rating: true,
  business_hours: { enabled: true, intervals: [{ day: "mon", start: "08:30", end: "17:15" }] },
  timezone: "Europe/Istanbul",
  sender: { legal_name: "Acme Ltd.", postal_address: "1 Example Street", contact: "hello@example.com" },
  feedback_categories: [{ key: "bug", icon: "bug", names: { en: "Something broke" } }],
  assignment_mode: "round_robin",
  assignment_cap: 7,
  signature: "The Acme team",
}
const workspace = { id: ws, name: "Test desk", timezone: "Europe/Berlin", week_start: "saturday" }

async function render(role: string) {
  const membership = { member_id: "mb_1", role, workspace }
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  qc.setQueryData(keys.inboxes(ws), [inbox])
  const draft = { d: draftOf(inbox as never), setD: () => {}, inbox, locked: role === "agent" }
  const cards = [UsageCard, NameCard, LanguageCard, ChatCards, HoursCards, AssignmentCard, SenderCards]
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
          h(
            Fragment,
            null,
            ...cards.map((card, i) => h(card as never, { key: i, draft } as never)),
            h(workspaceCards.NameCard as never, { key: "name", w: workspace } as never),
            h(workspaceCards.ReportsCard as never, { key: "reports", w: workspace } as never)
          ) as never
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/settings" })
  qc.clear()
  assert.equal(error, undefined)
  return html
}

test("an owner edits the product and the workspace in fields", async () => {
  const html = await render("owner")
  assert.match(html, /id="inbox-name"/)
  assert.match(html, /id="workspace-name"/)
  assert.match(html, />Save</)
})

test("an agent reads the same settings as values, with nothing to fill in or save", async () => {
  const html = await render("agent")
  assert.doesNotMatch(html, /<(?:input|textarea|select|button|form)\b|>Save</)
  for (const value of [
    "Acme",
    "acme-desk",
    "Orders and invoices",
    "#123456",
    "English, Turkish",
    "Hello there",
    "Merhaba",
    "Within an hour",
    "Something broke",
    "08:30 – 17:15",
    "Round robin",
    "Acme Ltd.",
    "1 Example Street",
    "The Acme team",
    "Test desk",
    "Saturday",
  ])
    assert.ok(html.includes(value), value)
})
