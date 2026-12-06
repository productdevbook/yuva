import { useSyncExternalStore } from "react"

export function cidOf(src: string) {
  const m = /^\s*cid:(.+)$/i.exec(src)
  if (!m) return undefined
  try {
    return decodeURIComponent(m[1].trim()).replace(/^<|>$/g, "")
  } catch {
    return m[1].trim()
  }
}

export function placedContentIds(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html")
  const ids = new Set<string>()
  for (const img of doc.querySelectorAll("img[src]")) {
    const id = cidOf(img.getAttribute("src") ?? "")
    if (id) ids.add(id)
  }
  return ids
}

function subscribeDark(change: () => void) {
  const mo = new MutationObserver(change)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
  return () => mo.disconnect()
}

export function useDark() {
  return useSyncExternalStore(subscribeDark, () => document.documentElement.classList.contains("dark"))
}

export const heights = new Map<string, number>()

export function knownHeight(key: string) {
  return heights.get(key)
}
