import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { OAuthRequest } from "@/lib/api"

answerWith(async () => new Response("", { status: 403 }))

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { MemberAppConsent } = await import("@/features/oauth/MemberAppConsent")
const { changesOf } = await import("@/lib/changes")

async function consent(client_id: string, resource: "api" | "mcp") {
  const req = {
    id: "or_1",
    client: { client_id, name: "Field app" },
    device_name: "Phone",
    first_party: true,
    resource,
    requested_scopes: ["conversations:read"],
    expires_at: "2099-01-01T00:00:00Z",
    workspaces: [{ workspace_id: "ws_1", name: "Test", role: "agent", scopes: ["conversations:read"] }],
  } as unknown as OAuthRequest
  const view = () =>
    h(
      I18nProvider,
      { i18n: setupI18n({ locale: "en", messages: { en: {} } }) },
      h(
        QueryClientProvider,
        { client: new QueryClient() },
        h(MemberAppConsent, { req, email: "ada@example.com", ended: null })
      )
    )
  const { error, html } = await renderComponent(view, { route: "/oauth/consent" })
  assert.equal(error, undefined)
  return html
}

const always = /always see and change your name/
const signsOut = /sign out your other signed-in apps/

test("a member app's consent names what it may do without a scope", async () => {
  const listed = await consent("https://app.example/client", "api")
  assert.match(listed, always)
  assert.doesNotMatch(listed, signsOut)
  const ours = await consent("yuva_client_ios", "api")
  assert.match(ours, always)
  assert.match(ours, signsOut)
  assert.doesNotMatch(await consent("https://app.example/client", "mcp"), always)
})

test("an edit sends only what was changed", () => {
  const from = { name: "VIP", color: "#111111", inbox_ids: ["ib_1"] }
  assert.deepEqual(changesOf({ ...from, color: "#222222", inbox_ids: ["ib_1"] }, from), { color: "#222222" })
  assert.deepEqual(changesOf({ ...from, inbox_ids: [] }, from), { inbox_ids: [] })
  assert.deepEqual(changesOf({ ...from }, from), {})
})
