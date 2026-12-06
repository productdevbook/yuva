import { idempotencyKey } from "@/features/settings/idempotency"
import { slugify } from "@/features/settings/slugify"
import { api, ApiError, unwrap } from "@/lib/api"
import type { components } from "@/lib/schema.gen"

type InboxInput = components["schemas"]["InboxCreate"]

function browserLanguage() {
  const tag = (navigator.language || "en").split("-")[0]!.toLowerCase()
  return /^[a-z]{2,3}$/.test(tag) ? tag : "en"
}

export async function createInbox(key: string, input: Pick<InboxInput, "name"> & Partial<InboxInput>) {
  const body = (slug: string): InboxInput => ({
    slug,
    mode: "async",
    ask_for_rating: false,
    default_locale: browserLanguage(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    ...input,
  })
  const post = (slug: string) =>
    unwrap(
      api.POST("/v1/inboxes", {
        params: { header: { "Idempotency-Key": idempotencyKey(key, "inbox", body(slug)) } },
        body: body(slug),
      })
    )
  const base = slugify(input.name) || "inbox"
  try {
    return await post(base)
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 409 || err.code === "idempotency_key_in_use") throw err
    return post(`${base}-${key.slice(0, 4)}`)
  }
}
