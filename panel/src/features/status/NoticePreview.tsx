import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useEffect } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailFrame } from "@/components/mail/MailFrame"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { api, unwrap } from "@/lib/api"
import type { components } from "@/lib/schema.gen"

type Update = components["schemas"]["StatusIncidentUpdateCreate"]

export function NoticePreview({
  pageId,
  incidentId,
  update,
  onClose,
}: {
  pageId: string
  incidentId: string
  update: Update
  onClose: () => void
}) {
  const { t } = useLingui()
  const preview = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/status-pages/{pageId}/incidents/{incidentId}/updates/preview", {
          params: { path: { pageId, incidentId } },
          body: update,
        })
      ),
  })
  const { mutate } = preview
  useEffect(() => mutate(), [mutate])
  return (
    <PanelDialog
      title={<Trans>E-mail preview</Trans>}
      description={<Trans>This is how subscribers would see the notice. Nothing is sent.</Trans>}
      className="sm:max-w-2xl"
      onClose={onClose}
    >
      <ErrorAlert error={preview.error} />
      {preview.isPending && <Skeleton className="h-64 w-full" />}
      {preview.data && (
        <div className="flex min-w-0 flex-col gap-2">
          <p className="truncate text-sm font-medium">{preview.data.subject}</p>
          <div className="max-h-[60vh] overflow-auto rounded-md border">
            <MailFrame html={preview.data.html} title={t`Notice e-mail preview`} />
          </div>
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
