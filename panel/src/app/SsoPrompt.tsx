import { lazy, Suspense } from "react"

import { useSsoPrompt } from "@/lib/sso"

const SsoDialog = lazy(() => import("@/app/SsoDialog").then((m) => ({ default: m.SsoDialog })))

export function SsoPrompt() {
  return useSsoPrompt() ? (
    <Suspense fallback={null}>
      <SsoDialog />
    </Suspense>
  ) : null
}
