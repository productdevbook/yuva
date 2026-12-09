import { cloneElement, Suspense, useState } from "react"

import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"

const TargetsDialog = lazy(() =>
  import("@/features/reports/targets/TargetsDialog").then((m) => ({ default: m.TargetsDialog }))
)

export function EditTargets({
  product,
  children,
}: {
  product: string
  children: React.ReactElement<React.ComponentProps<"button">>
}) {
  const { canManage } = useSession()
  const [open, setOpen] = useState(false)
  if (!canManage) return null
  return (
    <>
      {cloneElement(children, { "aria-haspopup": "dialog", onClick: () => setOpen(true) })}
      {open && (
        <Suspense fallback={null}>
          <TargetsDialog product={product} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
