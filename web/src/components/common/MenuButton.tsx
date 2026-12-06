import { Button as PlainButton } from "@base-ui/react/button"
import { Suspense, useId, useRef, useState } from "react"

import { MenuAnchor } from "@/components/common/menuAnchor"
import { Button } from "@/components/ui/button"

export function MenuButton({
  open,
  onOpenChange,
  load,
  menu,
  bare,
  ...props
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  load: () => Promise<unknown>
  menu: React.ReactNode
  bare?: boolean
} & React.ComponentProps<typeof Button>) {
  const anchor = useRef<HTMLButtonElement>(null)
  const labelId = useId()
  const [own, setOwn] = useState(false)
  const [byKeyboard, setByKeyboard] = useState(false)
  const shown = open ?? own
  const set = (next: boolean, keyboard = false) => {
    setByKeyboard(keyboard)
    setOwn(next)
    onOpenChange?.(next)
  }
  const Trigger = bare ? PlainButton : Button
  return (
    <>
      <Trigger
        ref={anchor}
        id={labelId}
        aria-haspopup="menu"
        aria-expanded={shown}
        data-popup-open={shown ? "" : undefined}
        onPointerEnter={() => void load()}
        onFocus={() => void load()}
        onClick={(e) => set(!shown, e.detail === 0)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown") return
          e.preventDefault()
          e.stopPropagation()
          set(true, true)
        }}
        {...props}
      />
      {shown && (
        <Suspense fallback={null}>
          <MenuAnchor value={{ anchor, labelId, byKeyboard, onClose: () => set(false) }}>{menu}</MenuAnchor>
        </Suspense>
      )}
    </>
  )
}
