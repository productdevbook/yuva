import { useSyncExternalStore } from "react"

const KEY = "single-key-shortcuts"
const listeners = new Set<() => void>()

export function singleKeysOn() {
  try {
    return localStorage.getItem(KEY) !== "off"
  } catch {
    return true
  }
}

export function setSingleKeys(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, "off")
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
  listeners.forEach((l) => l())
}

if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) listeners.forEach((l) => l())
  })

export function useSingleKeys() {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, singleKeysOn)
}
