import type { ClientConversation, ClientInbox, ClientSession } from "../src/client/api"

const at = "2026-10-13T10:00:00Z"
const inbox: ClientInbox = {
  id: "i1",
  name: "Support",
  branding: {},
  default_locale: "en",
  timezone: "UTC",
  mode: "async",
  business_hours: { enabled: false, intervals: [] },
  open_now: true,
  chat: {
    greeting: "Hi",
    launcher_position: "right",
    ask_email_offline: false,
    allow_anonymous: true,
    discussions: "off",
  },
  feedback_categories: [],
  feedback_category_items: [],
  ask_for_rating: false,
  attachments: { max_bytes: 1024, types: ["image/*"] },
}
const billing: ClientConversation = {
  id: "c1",
  kind: "conversation",
  subject: "Ada's invoice",
  status: "open",
  unread: true,
  can_rate: false,
  created_at: at,
}

export const identity = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function serveChat(): string[] {
  const requests: string[] = []
  globalThis.WebSocket = class {
    readyState = 0
    close() {}
  } as unknown as typeof WebSocket
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const route = `${init?.method ?? "GET"} ${new URL(String(input)).pathname}`
    requests.push(route)
    await pause(5)
    const reply = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
    if (/^GET \/client\/v1\/channels\/[^/]+$/.test(route)) return reply(200, inbox)
    if (route.endsWith("/lists")) return reply(200, { lists: [] })
    if (route === "POST /client/v1/session" || route === "GET /client/v1/session") {
      const { identity_token } = JSON.parse(String(init?.body ?? "{}")) as { identity_token?: string }
      const session: ClientSession = {
        token: identity_token ? "signed-in" : "visitor",
        expires_at: "2099-01-01T00:00:00Z",
        visitor_id: identity_token ? undefined : "v1",
        contact: { id: "k1", name: "Ada", identified: !!identity_token },
        inbox,
      }
      return reply(route.startsWith("POST") ? 201 : 200, session)
    }
    if (route === "GET /client/v1/conversations") {
      const signedIn = new Headers(init?.headers).get("authorization")?.includes("signed-in")
      return reply(200, { items: signedIn ? [billing] : [] })
    }
    return new Response(null, { status: 204 })
  }) as typeof fetch
  return requests
}
