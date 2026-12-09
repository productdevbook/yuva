import { OnDemand, usePopup, type PopupProps } from "@/components/OnDemand"
import { lazy } from "@/lib/lazy"

const OpenMenu = lazy(() => import("@/components/OpenMenu").then((m) => ({ default: m.OpenMenu })))

export function MenuButton({
  button,
  open: asked,
  onOpenChange,
  ...menu
}: PopupProps & { side?: "top" | "bottom"; align?: "start" | "end"; className?: string }) {
  const [open, setOpen] = usePopup({ open: asked, onOpenChange })
  return (
    <OnDemand popup="menu" button={button} open={open} onOpen={() => setOpen(true)}>
      <OpenMenu button={button} open={open} onOpenChange={setOpen} {...menu} />
    </OnDemand>
  )
}
