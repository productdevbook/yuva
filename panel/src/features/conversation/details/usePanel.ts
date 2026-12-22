import { useCallback, useState } from "react"

import { useMediaQuery } from "@/hooks/use-media-query"

export type Part = "earlier" | "fields" | "sla"

const KEY = "conversation-details"

function remembered() {
  try {
    return localStorage.getItem(KEY) !== "closed"
  } catch {
    return true
  }
}

function remember(open: boolean) {
  try {
    if (open) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, "closed")
  } catch {
    // Storage can be blocked; the panel then starts open.
  }
}

function show(part: Part, tries = 60) {
  const el = document.querySelector<HTMLElement>(`[data-part=${part}]`)
  if (el) {
    el.scrollIntoView({ block: "start" })
    const target = el.querySelector<HTMLElement>("input, button, a")
    ;(target ?? el).focus()
  } else if (tries > 0) requestAnimationFrame(() => show(part, tries - 1))
}

export function usePanel() {
  const inline = useMediaQuery("(min-width: 1280px)")
  const [beside, setBeside] = useState(remembered)
  const [over, setOver] = useState(false)
  const open = inline ? beside : over
  const set = useCallback(
    (next: boolean) => {
      if (!inline) return setOver(next)
      setBeside(next)
      remember(next)
    },
    [inline]
  )
  return {
    inline,
    open,
    close: () => set(false),
    toggle: (part?: Part) => {
      set(part ? true : !open)
      if (part) show(part)
    },
  }
}
