import type { PopupProps } from "@/components/OnDemand"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export function OpenPopover({
  button,
  open,
  onOpenChange,
  children,
  ...content
}: PopupProps & React.ComponentProps<typeof PopoverContent>) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={button} />
      <PopoverContent {...content}>{open && children}</PopoverContent>
    </Popover>
  )
}
