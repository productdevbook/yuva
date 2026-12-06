import { use, useRef } from "react"

import { MenuAnchor } from "@/components/common/menuAnchor"
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu"

const FIRST_ITEM = "[role^=menuitem]:not([data-disabled])"

export function MenuPopup(props: React.ComponentProps<typeof DropdownMenuContent>) {
  const menu = use(MenuAnchor)
  const popup = useRef<HTMLDivElement>(null)
  if (!menu) return null
  return (
    <DropdownMenu
      open
      onOpenChange={(open) => !open && menu.onClose()}
      onOpenChangeComplete={() => {
        if (menu.byKeyboard) popup.current?.querySelector<HTMLElement>(FIRST_ITEM)?.focus()
      }}
    >
      <DropdownMenuContent ref={popup} anchor={menu.anchor} aria-labelledby={menu.labelId} {...props} />
    </DropdownMenu>
  )
}
