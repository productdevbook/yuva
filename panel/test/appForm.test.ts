import assert from "node:assert/strict"
import { test } from "node:test"

import type { AppChannel } from "@/lib/api"

import "./browser.ts"

const { appChannelInput, appForm } = await import("@/features/settings/products/appForm")

const channel = (ask_email_offline: boolean) =>
  ({ allow_anonymous: true, ask_email_offline, platforms: ["ios"] }) as unknown as AppChannel

test("asking for an e-mail address is read from the channel and sent back", () => {
  for (const asks of [true, false]) {
    const form = appForm(channel(asks))
    assert.equal(form.askEmail, asks)
    assert.deepEqual(appChannelInput(form), { allow_anonymous: true, ask_email_offline: asks, platforms: ["ios"] })
    assert.equal(appChannelInput({ ...form, askEmail: !asks })?.ask_email_offline, !asks)
  }
})

test("a new app channel asks for an e-mail address", () => {
  assert.equal(appChannelInput(appForm())?.ask_email_offline, true)
})
