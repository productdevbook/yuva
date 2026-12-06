import { useRef } from "react"

const LONG_PRESS_MS = 450

export type Pick = { checked: boolean; selecting: boolean; onToggle: (range: boolean) => void }

function useLongPress(onLong?: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const held = useRef(false)
  const stop = () => clearTimeout(timer.current)
  return {
    onPointerDown: (e: React.PointerEvent) => {
      held.current = false
      if (!onLong || e.pointerType === "mouse") return
      timer.current = setTimeout(() => {
        held.current = true
        onLong()
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) stop()
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (e: React.MouseEvent) => {
      if (held.current) e.preventDefault()
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return
      held.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}

export function useRowPick(pick: Pick | undefined, onClick?: () => void) {
  const press = useLongPress(pick && (() => pick.onToggle(false)))
  const onPress = (e: React.MouseEvent) => {
    if (!pick?.selecting || (!e.shiftKey && !window.matchMedia("(hover: none)").matches)) return onClick?.()
    e.preventDefault()
    pick.onToggle(e.shiftKey)
  }
  return { press, onPress }
}
