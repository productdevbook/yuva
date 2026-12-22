import { immutable, publicFiles, revision } from "#hamur/service-worker"

declare const self: ServiceWorkerGlobalScope

type Payload = { title?: string; body?: string; url?: string; tag?: string }

const CACHE = `yuva-${revision}`
const PAYLOADS = "/_payloads.json"
const PRECACHE = [
  "/index.html",
  PAYLOADS,
  "/manifest.webmanifest",
  ...[...immutable, ...publicFiles].map(({ url }) => url).filter((url) => !/^\/(?:emojibase|pdfjs)\//.test(url)),
]
const NETWORK_ONLY = ["/v1/", "/client/v1/", "/ingress/", "/healthz", "/readyz", "/yuva.js", "/yuva-chat.js"]

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)))
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("yuva-") && key !== CACHE) await caches.delete(key)
      }
      await self.clients.claim()
    })()
  )
})

self.addEventListener("message", (event) => {
  // Tabs opened on a release before @hamur/pwa send "skip-waiting".
  if (event.data?.type === "SKIP_WAITING" || event.data?.type === "skip-waiting") void self.skipWaiting()
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (NETWORK_ONLY.some((p) => url.pathname.startsWith(p))) return
  const cached = (key: Request | string) => caches.match(key, { cacheName: CACHE, ignoreSearch: true })
  const networkFirst = (key: string) => fetch(request).catch(async () => (await cached(key)) ?? Response.error())
  event.respondWith(
    request.mode === "navigate"
      ? networkFirst("/index.html")
      : // A waiting release has another list, and the page reloads on every navigation with the one of this worker.
        url.pathname === PAYLOADS
        ? networkFirst(PAYLOADS)
        : cached(request).then((hit) => hit ?? fetch(request))
  )
})

function read(data: PushMessageData | null): Payload {
  try {
    return data?.json() ?? {}
  } catch {
    return { body: data?.text() }
  }
}

self.addEventListener("push", (event) => {
  const { title, body = "", url = "/", tag } = read(event.data)
  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    data: { url },
    ...(tag && { tag, renotify: true }),
  }
  event.waitUntil(self.registration.showNotification(title || "Yuva", options))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url ?? "/", self.location.origin)
  if (target.origin !== self.location.origin) return
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      const panel = windows.find((c) => c.focused) ?? windows[0]
      if (panel) {
        panel.postMessage({ type: "navigate", url: target.pathname + target.search + target.hash })
        await panel.focus().catch(() => {})
        return
      }
      await self.clients.openWindow(target.href)
    })()
  )
})

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      let sub = event.newSubscription
      if (!sub) {
        const res = await fetch("/v1/push/vapid-public-key", { credentials: "same-origin" })
        if (!res.ok) return
        const { public_key: key } = await res.json()
        sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      }
      const { endpoint, keys } = sub.toJSON()
      await fetch("/v1/me/push-subscriptions", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint, keys }),
      })
    })()
  )
})
