import { useLayoutEffect, useRef, useState } from "react"

export function useReturnFocus() {
  const form = useRef<HTMLFormElement>(null)
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement))
  useLayoutEffect(() => {
    const el = form.current
    return () => {
      const active = document.activeElement
      if (el && active !== document.body && !el.contains(active)) return
      const parent = el?.parentElement
      const before = el?.previousElementSibling
      queueMicrotask(() => {
        if (el?.isConnected || document.activeElement !== document.body) return
        const row = before?.isConnected ? (before.nextElementSibling ?? before) : parent?.firstElementChild
        const buttons = [...(row?.querySelectorAll("button") ?? [])]
        const target = opener?.isConnected
          ? opener
          : (buttons.find((x) => x.textContent === opener?.textContent) ?? buttons[0])
        if (target instanceof HTMLElement) target.focus()
      })
    }
  }, [opener])
  return form
}
