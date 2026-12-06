import { Trans } from "@lingui/react/macro"
import { CheckIcon, TriangleAlertIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Spinner } from "@/components/ui/spinner"
import type { Editing } from "@/features/broadcasts/useDraftEditing"

export function SaveLine({ edit }: { edit: Editing }) {
  if (edit.auto.error) return <ErrorAlert error={edit.auto.error} />
  return (
    <span role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground [&>svg]:size-3.5">
      {edit.held ? (
        <>
          <TriangleAlertIcon className="text-warn" />
          {edit.held}
        </>
      ) : edit.auto.saving ? (
        <>
          <Spinner />
          <Trans>Saving…</Trans>
        </>
      ) : (
        <>
          <CheckIcon />
          {edit.b.state === "draft" ? <Trans>Draft saved</Trans> : <Trans>Saved</Trans>}
        </>
      )}
    </span>
  )
}
