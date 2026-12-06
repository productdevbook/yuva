import type { PopupProps } from "@/components/OnDemand"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export function OpenMenu({
  button,
  open,
  onOpenChange,
  children,
  ...content
}: PopupProps & React.ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger render={button} />
      <DropdownMenuContent {...content}>{children}</DropdownMenuContent>
    </DropdownMenu>
  )
}
