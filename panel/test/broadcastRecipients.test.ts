import assert from "node:assert/strict"
import { test } from "node:test"

import { renderComponent } from "hamur/test"

import { answerWith } from "./browser.ts"

import type { Broadcast } from "@/lib/api"

const ws = "ws_1"
answerWith(async () => new Response("", { status: 403 }))

const { createElement: h } = await import("react")
const { setupI18n } = await import("@lingui/core")
const { I18nProvider } = await import("@lingui/react")
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query")
const { SessionProvider } = await import("@/lib/session")
const { ApiError } = await import("@/lib/api")
const { keys } = await import("@/lib/keys")
const { Recipients } = await import("@/features/broadcasts/Recipients")

async function render(failed: boolean) {
  const membership = { member_id: "mb_1", role: "owner", workspace: { id: ws, name: "Test" } }
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  })
  const key = keys.broadcastDeliveries(ws, "bc_1", "", "", false, "")
  if (failed)
    await qc
      .fetchInfiniteQuery({
        queryKey: key,
        queryFn: () => Promise.reject(new ApiError(500, {})),
        initialPageParam: undefined,
      })
      .catch(() => {})
  else qc.setQueryData(key, { pages: [{ items: [] }], pageParams: [undefined] })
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
          h(Recipients, { b: { id: "bc_1" } as Broadcast })
        )
      )
    )
  const { error, html } = await renderComponent(view, { route: "/broadcasts/bc_1" })
  qc.clear()
  assert.equal(error, undefined)
  return html
}

test("recipients that did not load show the error with a retry, not an empty list", async () => {
  const failed = await render(true)
  assert.match(failed, /role="alert"[\s\S]*Try again/)
  assert.doesNotMatch(failed, /Nobody is on the list/)
  const empty = await render(false)
  assert.match(empty, /Nobody is on the list/)
  assert.doesNotMatch(empty, /Try again/)
})
