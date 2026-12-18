import { Trans } from "@lingui/react/macro"
import { Suspense } from "react"
import { useBlocker } from "@hamur/adapter-react"

import { isReplacing } from "@/hooks/use-replace"
import { lazy } from "@/lib/lazy"
import { useHasUnsaved } from "@/lib/unsaved"

const ConfirmDialog = lazy(() => import("@/components/ConfirmDialog").then((m) => ({ default: m.ConfirmDialog })))

const pageOf = (fullPath: string) => fullPath.split("#", 1)[0]

export function UnsavedGuard() {
  const unsaved = useHasUnsaved()
  const blocker = useBlocker(
    ({ from, to, type }) =>
      unsaved && !(type === "goto" && isReplacing()) && pageOf(from.fullPath) !== (to && pageOf(to.fullPath))
  )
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
