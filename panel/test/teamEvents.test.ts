import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { EventLine } = await import("@/features/conversation/messages/Events")

const ws = "ws_1"
const membership = { member_id: "mb_1", role: "agent", workspace: { id: ws, name: "Test" } }

async function line(teamId: string | undefined, teams?: { id: string; name: string }[]) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
  if (teams) qc.setQueryData(["ws", ws, "teams"], teams)
  const m = {
    id: "ms_1",
    created_at: "2026-12-01T10:00:00Z",
    author: { type: "system" },
    event: { type: "team_assigned", team_id: teamId },
  }
  const ctx = { members: new Map(), labels: [], inboxes: [] }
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
          h(EventLine, { m, ctx } as never)
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/inbox" })
  qc.clear()
  assert.equal(error, undefined)
  return html.replace(/<[^>]*>/g, "")
}

const mine = [{ id: "tm_1", name: "Billing" }]

test("a team event names the team", async () => {
  assert.match(await line("tm_1", mine), /Team: Billing/)
  assert.match(await line(undefined, mine), /Team: None/)
})

test("a team the member cannot see is not called deleted", async () => {
  assert.match(await line("tm_2", mine), /Team: Another team/)
})

test("without the list of teams the event claims nothing about the team", async () => {
  assert.doesNotMatch(await line("tm_1"), /Team:|Another|Deleted/)
})
