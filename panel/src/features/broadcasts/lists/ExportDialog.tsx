import { Trans } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { api, type MailingList } from "@/lib/api"
import { saveDownload } from "@/lib/download"

const FORMATS = { csv: "CSV", json: "JSON", iys: "İYS" }

type Format = keyof typeof FORMATS

export function ExportDialog({ list, onClose }: { list: MailingList; onClose: () => void }) {
  const [since, setSince] = useState("")
  const status = list.kind === "status"
  const save = useMutation({
    mutationFn: (format: Format) =>
      saveDownload(
        api.GET("/v1/lists/{listId}/consent-export", {
          params: {
            path: { listId: list.id },
            query: { format, since: since ? new Date(`${since}T00:00:00`).toISOString() : undefined },
          },
          parseAs: "blob",
        }),
        format === "iys" ? `iys-${list.name}.csv` : `consent-${list.name}.${format}`
      ),
  })
  const formats = (Object.keys(FORMATS) as Format[]).filter((f) => !status || f !== "iys")
  return (
    <PanelDialog
      title={<Trans>Consent export</Trans>}
      description={
        <Trans>
          One row per event, oldest first: who agreed or left, when, how, from which page and IP address, and the words
          they saw. Keep it as proof of consent (GDPR Art. 7, KVKK), to answer a person who asks what you hold, or to
          register consents with İYS yourself. Spreadsheet formulas in the CSV are made harmless.
        </Trans>
      }
      onClose={onClose}
    >
      <Field>
        <FieldLabel htmlFor="export-since">
          <Trans context="date range">From (optional)</Trans>
        </FieldLabel>
        <Input id="export-since" type="date" value={since} onChange={(e) => setSince(e.target.value)} />
        {!status && (
          <FieldDescription>
            <Trans>
              The İYS file has one row per subscriber in İYS&apos;s columns, ONAY for subscribed and RET for
              unsubscribed, for Turkish senders to upload to İYS themselves. Pending subscriptions are left out.
            </Trans>
          </FieldDescription>
        )}
      </Field>
      <ErrorAlert error={save.error} />
      <DialogFooter>
        {formats.map((f) => (
          <Button key={f} variant="outline" disabled={save.isPending} onClick={() => save.mutate(f)}>
            <DownloadIcon data-icon="inline-start" />
            {FORMATS[f]}
          </Button>
        ))}
      </DialogFooter>
    </PanelDialog>
  )
}
