import { createRequire } from "node:module"

// The panel's stores pass no server snapshot; the client one stands in so the tree renders on the server.
const react = createRequire(import.meta.url)("react")
const clientStore = react.useSyncExternalStore
react.useSyncExternalStore = (subscribe: unknown, get: () => unknown, server?: () => unknown) =>
  clientStore(subscribe, get, server ?? get)

type Answer = (request: Request) => Promise<Response>

let answer: Answer = async () => new Response("", { status: 403 })

// The API client keeps the fetch it finds when it loads, and every test file of a run shares that client.
globalThis.fetch = ((request: Request) => answer(request)) as unknown as typeof fetch

export function answerWith(next: Answer) {
  answer = next
}

const events = { addEventListener: () => {}, removeEventListener: () => {} }
Object.assign(globalThis, events, {
  window: globalThis,
  location: new URL("http://localhost/inbox"),
  document: { ...events, documentElement: { classList: { contains: () => false } }, visibilityState: "visible" },
  matchMedia: () => ({ matches: false, ...events }),
})
