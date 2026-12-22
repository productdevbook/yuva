import { useRef, useState } from "react"

const POPUPS = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]'
const openersOf = new WeakMap<Element, Element[]>()

function triggerOf(popup: Element) {
  return popup.id ? document.querySelector(`[aria-controls="${CSS.escape(popup.id)}"]`) : null
}

export function openersFrom(focused: Element | null | undefined): Element[] {
  const chain: Element[] = []
  let at = focused
  while (at && at !== document.body && !chain.includes(at)) {
    chain.push(at)
    const popup = at.closest(POPUPS)
    if (!popup) break
    const known = openersOf.get(popup)
    if (known) return [...chain, ...known]
    at = triggerOf(popup)
  }
  return chain
}

export function returnTarget(openers: Element[], popup: Element | null): HTMLElement | boolean {
  const active = document.activeElement
  if (active && active !== document.body && !popup?.contains(active)) return false
  return (openers.find((el) => el.isConnected) as HTMLElement | undefined) ?? true
}

export function useOpener(own?: () => HTMLElement | boolean) {
  const [openers] = useState(() => (typeof document === "undefined" ? [] : openersFrom(document.activeElement)))
  const popup = useRef<HTMLDivElement>(null)
  return {
    ref: (el: HTMLDivElement | null) => {
      if (!el) return
      popup.current = el
      openersOf.set(el, openers)
    },
    finalFocus: () => {
      const wanted = own?.() ?? true
      return wanted === true ? returnTarget(openers, popup.current) : wanted
    },
  }
}
