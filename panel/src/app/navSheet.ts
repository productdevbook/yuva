import { useSyncExternalStore } from "react"

let shown = false
const listeners = new Set<() => void>()

export function setNavSheet(open: boolean) {
  if (open === shown) return
  shown = open
  listeners.forEach((l) => l())
}

export function toggleNavSheet() {
  setNavSheet(!shown)
}

export function useNavSheet() {
  const open = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => shown
  )
  return [open, setNavSheet] as const
}
