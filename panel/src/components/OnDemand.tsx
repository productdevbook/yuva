import { cloneElement, Suspense, useState } from "react"

export type PopupProps = {
  button: React.ReactElement<React.ComponentProps<"button">>
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

export function usePopup({ open, onOpenChange }: Pick<PopupProps, "open" | "onOpenChange">) {
  const [own, setOwn] = useState(false)
  return [open ?? own, onOpenChange ?? setOwn] as const
}

export function OnDemand({
  popup,
  button,
  open,
  onOpen,
  children,
}: {
  popup: "menu" | "dialog"
  button: PopupProps["button"]
  open: boolean
  onOpen: () => void
  children: React.ReactNode
}) {
  const [used, setUsed] = useState(open)
  if (open && !used) setUsed(true)
  const closed = cloneElement(button, {
    "aria-haspopup": popup,
    "aria-expanded": false,
    onClick: onOpen,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (popup !== "menu" || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return
      e.preventDefault()
      onOpen()
    },
  })
  return used ? <Suspense fallback={closed}>{children}</Suspense> : closed
}
