import { lazy, Suspense } from "react"

import { useSsoPrompt } from "@/lib/sso"

const SsoRequiredDialog = lazy(() => import("@/app/SsoRequiredDialog").then((m) => ({ default: m.SsoRequiredDialog })))

export function SsoPrompt() {
  return useSsoPrompt() ? (
    <Suspense fallback={null}>
      <SsoRequiredDialog />
    </Suspense>
  ) : null
}
