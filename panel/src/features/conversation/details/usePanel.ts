import { useCallback, useState } from "react"

import { useMediaQuery } from "@/hooks/use-media-query"

export type Part = "earlier" | "fields" | "sla"

const KEY = "conversation-details"
const PANEL = 288
const LETTER = 640
const LETTER_MARGINS = 74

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

function useFits(width: number) {
  const [fits, setFits] = useState(false)
  const box = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return
      const measure = () => setFits(el.clientWidth >= width)
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(el)
      return () => observer.disconnect()
    },
    [width]
  )
  return [box, fits] as const
}

export function usePanel(letters: boolean) {
  const wide = useMediaQuery("(min-width: 1280px)")
  const [box, fits] = useFits(PANEL + LETTER + LETTER_MARGINS)
  const inline = wide && (!letters || fits)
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
  const panel = {
    inline,
    open,
    close: () => set(false),
    toggle: (part?: Part) => {
      set(part ? true : !open)
      if (part) show(part)
    },
  }
  return [panel, box] as const
}
