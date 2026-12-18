import { navigateTo, type AppContext } from "hamur/app"
import { useSyncExternalStore } from "react"

const DISMISSED_KEY = "yuva.update-dismissed"
const listeners = new Set<() => void>()

function readDismissed() {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === "1"
  } catch {
    return false
  }
}

let dismissed = readDismissed()

export function setUpdateDismissed(on: boolean) {
  dismissed = on
  listeners.forEach((l) => l())
  try {
    if (on) sessionStorage.setItem(DISMISSED_KEY, "1")
    else sessionStorage.removeItem(DISMISSED_KEY)
  } catch {
    return
  }
}

export function useUpdateDismissed() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => dismissed
  )
}

function watch(reg: ServiceWorkerRegistration) {
  const check = () => void reg.update().catch(() => {})
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check()
  })
  setInterval(check, 60 * 60 * 1000)
  reg.addEventListener("updatefound", () => {
    const next = reg.installing
    next?.addEventListener("statechange", () => {
      if (next.state === "installed") setUpdateDismissed(false)
    })
  })
}

export function startPwa(app: AppContext) {
  if (!("serviceWorker" in navigator)) return
  const mounted = new Promise<unknown>((done) => app.hooks.hook("app:mounted", done))
  navigator.serviceWorker.addEventListener("message", ({ data }) => {
    if (data?.type === "navigate") void mounted.then(() => navigateTo(data.url))
  })
  if (import.meta.env.PROD)
    void navigator.serviceWorker
      .register("/sw.js")
      .then(watch)
      .catch(() => {})
}
