import { Suspense, useEffect, useState } from "react"

import { setRequiredAsker } from "@/features/fields/required"
import type { RequiredRequest } from "@/features/fields/RequiredFieldsDialog"
import { lazy } from "@/lib/lazy"

const RequiredFieldsDialog = lazy(() =>
  import("@/features/fields/RequiredFieldsDialog").then((m) => ({ default: m.RequiredFieldsDialog }))
)

export function RequiredFieldsHost() {
  const [request, setRequest] = useState<RequiredRequest | null>(null)
  useEffect(() => {
    setRequiredAsker(
      (conversationId, field) =>
        new Promise<boolean>((resolve) => {
          setRequest((prev) => {
            prev?.resolve(false)
            return { conversationId, field, resolve }
          })
        })
    )
    return () => setRequiredAsker(null)
  }, [])
  const finish = (done: boolean) => {
    request?.resolve(done)
    setRequest(null)
  }
  return request ? (
    <Suspense fallback={null}>
      <RequiredFieldsDialog request={request} onDone={finish} />
    </Suspense>
  ) : null
}
