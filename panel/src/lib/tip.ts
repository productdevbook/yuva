import { useEffect, useSyncExternalStore } from "react"

type WithTip = typeof import("@/components/Tip").withTip

let loaded: WithTip | null = null
let started = false
const listeners = new Set<() => void>()

function load() {
  if (started) return
  started = true
  void import("@/components/Tip").then((m) => {
    loaded = m.withTip
    listeners.forEach((l) => l())
  })
}

export function useTip() {
  useEffect(() => {
    if (loaded || started) return
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200))
    idle(load)
  }, [])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => loaded
  )
}
