import { popupClass } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export default function Popup({
  anchor,
  onClose,
  className,
  children,
}: {
  anchor: React.RefObject<Element | null>
  onClose: () => void
  className?: string
  children: React.ReactNode
}) {
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverContent
        align="start"
        anchor={anchor}
        sideOffset={6}
        className={cn(popupClass, "max-h-vh-70 w-75 max-w-viewport gap-0 overflow-y-auto rounded-xl ring-0", className)}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}
