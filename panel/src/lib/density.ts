import { useSyncExternalStore } from "react"

export type Density = "comfortable" | "compact"

const KEY = "density"
const listeners = new Set<() => void>()
let chosen: Density | undefined

function read(): Density {
  if (chosen) return chosen
  try {
    return localStorage.getItem(KEY) === "compact" ? "compact" : "comfortable"
  } catch {
    return "comfortable"
  }
}

export function setDensity(v: Density) {
  chosen = v
  try {
    if (v === "comfortable") localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, v)
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  const storage = (e: StorageEvent) => {
    if (e.key !== KEY) return
    chosen = undefined
    l()
  }
  window.addEventListener("storage", storage)
  return () => {
    listeners.delete(l)
    window.removeEventListener("storage", storage)
  }
}

export function useDensity(): Density {
  return useSyncExternalStore(subscribe, read)
}
