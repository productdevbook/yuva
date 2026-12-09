import { Suspense, useState } from "react"

import type { PickTimeDialog as Dialog } from "@/components/SendLater"
import { lazy } from "@/lib/lazy"

const SendLaterItems = lazy(() => import("@/components/SendLater").then((m) => ({ default: m.SendLaterItems })))
const PickTimeDialog = lazy(() => import("@/components/SendLater").then((m) => ({ default: m.PickTimeDialog })))

export function useLaterTime({
  title,
  confirm,
  initial,
  onPick,
}: Omit<React.ComponentProps<typeof Dialog>, "onClose">) {
  const [open, setOpen] = useState(false)
  return {
    items: <SendLaterItems onPick={onPick} onCustom={() => setOpen(true)} />,
    dialog: open && (
      <Suspense fallback={null}>
        <PickTimeDialog
          title={title}
          confirm={confirm}
          initial={initial}
          onPick={onPick}
          onClose={() => setOpen(false)}
        />
      </Suspense>
    ),
  }
}
