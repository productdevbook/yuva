import { lazy, Suspense, useRef } from "react"

import { Button } from "@/components/ui/button"

const load = () => import("@/components/common/Popup")
const Popup = lazy(load)

export function PopupButton({
  open,
  onOpenChange,
  popup,
  popupClassName,
  ...props
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  popup: React.ReactNode
  popupClassName?: string
} & React.ComponentProps<typeof Button>) {
  const anchor = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  return (
    <>
      <Button
        ref={anchor}
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={() => void load()}
        onPointerDown={() => {
          wasOpen.current = open
        }}
        onClick={() => {
          onOpenChange(!wasOpen.current)
          wasOpen.current = false
        }}
        {...props}
      />
      {open && (
        <Suspense fallback={null}>
          <Popup anchor={anchor} onClose={() => onOpenChange(false)} className={popupClassName}>
            {popup}
          </Popup>
        </Suspense>
      )}
    </>
  )
}
