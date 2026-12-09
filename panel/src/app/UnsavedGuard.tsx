import { Trans } from "@lingui/react/macro"
import { Suspense, useEffect } from "react"
import { useBlocker } from "react-router"

import { lazy } from "@/lib/lazy"
import { useHasUnsaved } from "@/lib/unsaved"

const ConfirmDialog = lazy(() => import("@/components/ConfirmDialog").then((m) => ({ default: m.ConfirmDialog })))

export function UnsavedGuard() {
  const unsaved = useHasUnsaved()
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      unsaved &&
      historyAction !== "REPLACE" &&
      currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search
  )
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [unsaved])
  if (blocker.state !== "blocked") return null
  const { proceed, reset } = blocker
  return (
    <Suspense fallback={null}>
      <ConfirmDialog
        request={{
          title: <Trans>Leave without saving?</Trans>,
          description: <Trans>The changes you made on this page have not been saved.</Trans>,
          confirm: <Trans>Leave</Trans>,
          run: proceed,
        }}
        onCancel={reset}
      />
    </Suspense>
  )
}
