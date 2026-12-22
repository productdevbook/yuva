import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import type { Channel } from "@/lib/api"

import "./browser.ts"

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient } = await import("@tanstack/react-query")
const { needsAttention } = await import("@/features/settings/products/channelState")
const { ChannelStateBadge, SendingFailure } = await import("@/features/settings/products/ChannelText")
const { keys } = await import("@/lib/keys")
const { applyEvent } = await import("@/lib/live")

const channel = (id: string, inbox: string, sending: Channel["sending"]) =>
  ({
    id,
    inbox_id: inbox,
    kind: "email",
    name: "Support mail",
    settings: {},
    email: { address: "support@example.com", smtp: { host: "smtp.example.com" } },
    sending,
  }) as unknown as Channel

const failing = channel("ch_1", "in_1", {
  state: "failing",
  failing_since: "2026-12-21T12:00:00Z",
  last_error: "535 authentication failed",
  last_error_at: "2026-12-22T12:30:00Z",
})
const working = channel("ch_1", "in_1", { state: "ok" })

async function render(ch: Channel) {
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(ChannelStateBadge, { ch }),
      h(SendingFailure, { ch, named: true })
    )
  const { error, html } = await renderComponent(view, { route: "/settings" })
  assert.equal(error, undefined)
  return html.replace(/<!-- -->/g, "").replace(/<[^>]*>/g, "|")
}

test("a channel that cannot send says since when, with the last error and its time", async () => {
  assert.equal(needsAttention(failing), true)
  const text = await render(failing)
  assert.match(text, /Support mail\| · Sending fails since Dec 21, 2026/)
  assert.match(text, /Last error \(Dec 22, 2026[^)]*\): \|535 authentication failed/)
  assert.doesNotMatch(text, /Live/)
})

test("the notice is gone once the channel sends again", async () => {
  assert.equal(needsAttention(working), false)
  const text = await render(working)
  assert.match(text, /Live/)
  assert.doesNotMatch(text, /Sending fails|Last error/)
})

test("a change of the inbox reads its channels again, not those of others", () => {
  const qc = new QueryClient()
  qc.setQueryData(keys.channels("ws_1", "in_1"), [failing])
  qc.setQueryData(keys.channels("ws_1", "in_2"), [])
  qc.setQueryData(keys.channel("ws_1", "ch_1"), failing)
  qc.setQueryData(keys.channel("ws_1", "ch_2"), channel("ch_2", "in_2", { state: "ok" }))
  applyEvent(qc, { ws: "ws_1", memberId: "mb_1" }, {
    type: "inbox.updated",
    data: { id: "in_1", name: "Support" },
  } as unknown as Parameters<typeof applyEvent>[2])
  const stale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated
  assert.equal(stale(keys.channels("ws_1", "in_1")), true)
  assert.equal(stale(keys.channel("ws_1", "ch_1")), true)
  assert.equal(stale(keys.channels("ws_1", "in_2")), false)
  assert.equal(stale(keys.channel("ws_1", "ch_2")), false)
  qc.clear()
})
