import { Suspense, useState } from "react"

import type { ConfirmRequest } from "@/components/ConfirmDialog"
import { lazy } from "@/lib/lazy"

const ConfirmDialog = lazy(() => import("@/components/ConfirmDialog").then((m) => ({ default: m.ConfirmDialog })))

export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const dialog = request && (
    <Suspense fallback={null}>
      <ConfirmDialog request={request} onClose={() => setRequest(null)} />
    </Suspense>
  )
  return [setRequest, dialog] as const
}
