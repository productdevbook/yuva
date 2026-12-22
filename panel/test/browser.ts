import { createRequire } from "node:module"

// The panel's stores pass no server snapshot; the client one stands in so the tree renders on the server.
const react = createRequire(import.meta.url)("react")
const clientStore = react.useSyncExternalStore
react.useSyncExternalStore = (subscribe: unknown, get: () => unknown, server?: () => unknown) =>
  clientStore(subscribe, get, server ?? get)

const events = { addEventListener: () => {}, removeEventListener: () => {} }
Object.assign(globalThis, events, {
  window: globalThis,
  location: new URL("http://localhost/inbox"),
  document: { ...events, documentElement: { classList: { contains: () => false } }, visibilityState: "visible" },
  matchMedia: () => ({ matches: false, ...events }),
})
