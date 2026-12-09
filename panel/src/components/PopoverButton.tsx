import { OnDemand, usePopup, type PopupProps } from "@/components/OnDemand"
import { lazy } from "@/lib/lazy"

const OpenPopover = lazy(() => import("@/components/OpenPopover").then((m) => ({ default: m.OpenPopover })))

export function PopoverButton({
  button,
  open: asked,
  onOpenChange,
  ...popover
}: PopupProps & { side?: "top" | "bottom"; align?: "start" | "end"; className?: string }) {
  const [open, setOpen] = usePopup({ open: asked, onOpenChange })
  return (
    <OnDemand popup="dialog" button={button} open={open} onOpen={() => setOpen(true)}>
      <OpenPopover button={button} open={open} onOpenChange={setOpen} {...popover} />
    </OnDemand>
  )
}
