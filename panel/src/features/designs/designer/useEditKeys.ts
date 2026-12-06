import { useEffect } from "react"

import { showBlock } from "@/features/designs/designer/useDesign"
import type { Designer } from "@/features/designs/designer/context"
import { walk } from "@/features/designs/doc"
import { useLatest } from "@/hooks/use-latest"

const LAYER = ':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]):not([data-closed])'

function typingIn(el: EventTarget | null) {
  return el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
}

export function useEditKeys(
  d: Designer,
  actions: { undo: () => void; redo: () => void; save: () => void; dragging: boolean }
) {
  const ref = useLatest({ d, actions })
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      const { d: designer, actions: act } = ref.current
      const { selected } = designer
      const meta = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      const layer = [...document.querySelectorAll(LAYER)].some((el) => el.checkVisibility())
      if (meta && key === "s") return act.save
      if (act.dragging) return
      if (layer || designer.readOnly) return
      if (meta && !e.altKey && key === "z") return e.shiftKey ? act.redo : act.undo
      if (meta && !e.altKey && key === "y") return act.redo
      if (typingIn(e.target)) {
        const field = e.target as HTMLElement
        return e.key === "Escape" ? () => field.blur() : undefined
      }
      if (meta) return key === "d" && selected ? () => designer.duplicate(selected) : undefined
      const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0
      if (by && e.altKey) return selected ? () => designer.nudge(selected, by) : undefined
      if (by) {
        if (e.target instanceof Element && e.target.closest('[role="slider"], [role="tablist"]')) return
        const ids = walk(designer.doc).map((x) => x.block.id)
        const at = selected ? ids.indexOf(selected) + by : by > 0 ? 0 : ids.length - 1
        const id = ids[Math.max(0, Math.min(ids.length - 1, at))]
        return id
          ? () => {
              designer.select(id)
              showBlock(id)
            }
          : undefined
      }
      if (e.altKey || !selected) return
      if (e.key === "Backspace" || e.key === "Delete") return () => designer.remove(selected)
      if (e.key === "Escape") return () => designer.select(null)
    }
    const onKey = (e: KeyboardEvent) => {
      const run = handle(e)
      if (!run) return
      e.preventDefault()
      e.stopPropagation()
      run()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [ref])
}
