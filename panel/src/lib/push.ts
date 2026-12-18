import { subscribePush } from "@hamur/pwa/client"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import { api, ApiError, unwrap } from "@/lib/api"

export const pushKeys = {
  vapid: ["push", "vapid"] as const,
  subscriptions: ["me", "push-subscriptions"] as const,
  browser: ["push", "browser"] as const,
}

type PushSupport = "supported" | "unsupported" | "needs-install"

export function pushSupport(): PushSupport {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "supported"
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  if (ios && !window.matchMedia("(display-mode: standalone)").matches) return "needs-install"
  return "unsupported"
}

function deviceLabel(): string {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /SamsungBrowser\//.test(ua)
          ? "Samsung Internet"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser"
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPod/.test(ua)
      ? "iPhone"
      : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
        ? "iPad"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Windows/.test(ua)
            ? "Windows"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : ""
  return os ? `${browser} · ${os}` : browser
}

async function vapidKey() {
  try {
    return (await unwrap(api.GET("/v1/push/vapid-public-key"))).public_key
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export function useVapidKey() {
  return useQuery({
    queryKey: pushKeys.vapid,
    queryFn: vapidKey,
    staleTime: Infinity,
    enabled: pushSupport() === "supported",
  })
}

async function browserSubscription() {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export function useBrowserSubscription() {
  return useQuery({
    queryKey: pushKeys.browser,
    queryFn: async () => (await browserSubscription())?.endpoint ?? null,
    enabled: pushSupport() === "supported",
  })
}

async function register({ endpoint = "", keys }: PushSubscriptionJSON) {
  return unwrap(
    api.POST("/v1/me/push-subscriptions", {
      body: {
        endpoint,
        keys: { p256dh: keys?.p256dh ?? "", auth: keys?.auth ?? "" },
        user_agent: deviceLabel(),
      },
    })
  )
}

async function ensureSubscription(vapidKey: string) {
  const sub = await subscribePush(vapidKey).catch(async (err: unknown) => {
    // The browser keeps one subscription, and this one was made with another server key.
    if (!(err instanceof DOMException && err.name === "InvalidStateError")) throw err
    await (await browserSubscription())?.unsubscribe()
    return subscribePush(vapidKey)
  })
  return register(sub)
}

export async function subscribe(vapidKey: string) {
  if ((await Notification.requestPermission()) !== "granted") return "denied" as const
  await ensureSubscription(vapidKey)
  return "subscribed" as const
}

export async function unsubscribe(id: string | undefined) {
  if (id)
    await unwrap(
      api.DELETE("/v1/me/push-subscriptions/{pushSubscriptionId}", { params: { path: { pushSubscriptionId: id } } })
    )
  await (await browserSubscription())?.unsubscribe()
}

export function useRegisterPushOnStart() {
  const qc = useQueryClient()
  useEffect(() => {
    if (pushSupport() !== "supported" || Notification.permission !== "granted") return
    void qc
      .fetchQuery({ queryKey: pushKeys.vapid, queryFn: vapidKey, staleTime: Infinity })
      .then((key) => (key ? ensureSubscription(key) : null))
      .then((saved) => {
        if (!saved) return
        void qc.invalidateQueries({ queryKey: pushKeys.subscriptions })
        void qc.invalidateQueries({ queryKey: pushKeys.browser })
      })
      .catch(() => {})
  }, [qc])
}
