import { lazy, Suspense, useState } from "react"

import type { ConfirmRequest } from "@/components/common/ConfirmAlert"

const ConfirmAlert = lazy(() => import("@/components/common/ConfirmAlert").then((m) => ({ default: m.ConfirmAlert })))

export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const dialog = request && (
    <Suspense fallback={null}>
      <ConfirmAlert request={request} onClose={() => setRequest(null)} />
    </Suspense>
  )
  return [setRequest, dialog] as const
}
