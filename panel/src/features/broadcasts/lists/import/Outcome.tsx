import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { downloadErrors, hasErrorRows, refused } from "@/features/broadcasts/importQueries"
import { Steps } from "@/features/broadcasts/lists/import/ImportState"
import { Counts } from "@/features/broadcasts/lists/import/Review"
import { useNumber } from "@/features/broadcasts/numbers"
import type { ListImport } from "@/lib/api"
import { formatDate, formatDateTime } from "@/lib/format"

export function Running({
  imp,
  onCancel,
  cancelling,
}: {
  imp: ListImport
  onCancel?: () => void
  cancelling: boolean
}) {
  const { t } = useLingui()
  const num = useNumber()
  const done = num(imp.rows_done)
  const total = num(imp.rows_total)
  const validating = imp.state === "validating"
  return (
    <div className="flex flex-col gap-5">
      <Steps step={validating ? 2 : 4} />
      <div role="status" className="flex max-w-160 flex-col gap-3 text-sm">
        <p className="font-medium">{validating ? <Trans>Checking every address…</Trans> : <Trans>Importing…</Trans>}</p>
        <Progress
          aria-label={t`Import`}
          value={validating || !imp.rows_total ? null : Math.min(100, (imp.rows_done / imp.rows_total) * 100)}
        />
        <p className="text-muted-foreground">
          {validating ? (
            <Trans>
              Nothing is added yet. The file is read, each domain is asked whether it takes mail, and duplicates and
              addresses that may not get mail are found.
            </Trans>
          ) : (
            <Trans>
              {done} of {total} rows
            </Trans>
          )}
        </p>
      </div>
      {!validating && (
        <Counts
          rows={[
            [imp.reconfirm ? t`Waiting for confirmation` : t`Added`, imp.counts.added],
            [t`Already on the list`, imp.counts.existing],
            [t`Left out`, refused(imp.counts)],
          ]}
        />
      )}
      <p className="text-sm text-muted-foreground">
        <Trans>You can leave this page; the import goes on.</Trans>
      </p>
      {onCancel && (
        <Button variant="outline" className="self-start" onClick={onCancel} disabled={cancelling}>
          <Trans>Cancel import</Trans>
        </Button>
      )}
    </div>
  )
}

function LeftOut({ listId, imp }: { listId: string; imp: ListImport }) {
  const { i18n } = useLingui()
  const [now] = useState(() => Date.now())
  const save = useMutation({ mutationFn: () => downloadErrors(listId, imp) })
  if (!hasErrorRows(imp.counts)) return null
  const until = imp.errors_until ? formatDate(imp.errors_until, i18n.locale) : ""
  if (imp.errors_until && Date.parse(imp.errors_until) <= now)
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>The rows left out are no longer kept.</Trans>
      </p>
    )
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>
        <DownloadIcon data-icon="inline-start" />
        <Trans>Download the rows left out</Trans>
      </Button>
      {until && (
        <span className="text-sm text-muted-foreground">
          <Trans>Available until {until}</Trans>
        </span>
      )}
      <ErrorAlert error={save.error} />
    </div>
  )
}

export function Result({ listId, imp, onAnother }: { listId: string; imp: ListImport; onAnother?: () => void }) {
  const { t, i18n } = useLingui()
  const { counts } = imp
  const finished = imp.finished_at ? formatDateTime(imp.finished_at, i18n.locale) : ""
  return (
    <div className="flex flex-col gap-5">
      {imp.state === "failed" ? (
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon />
          <AlertDescription>
            <p>
              <Trans>The import failed, and nothing was added from the file.</Trans>
            </p>
            {imp.error && <p>{imp.error}</p>}
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <h2 className="font-medium">
            {imp.state === "cancelled" ? (
              <Trans>Cancelled. What was added before stays.</Trans>
            ) : (
              <Trans>Import finished</Trans>
            )}
          </h2>
          <Counts
            refusals={counts}
            rows={[
              [imp.reconfirm ? t`Waiting for confirmation` : t`Subscribers added`, counts.added],
              [t`New contacts created`, counts.created_contacts],
              [t`Already on the list`, counts.existing],
            ]}
          />
          {finished && (
            <p className="text-sm text-muted-foreground">
              <Trans>Ended {finished}</Trans>
            </p>
          )}
        </>
      )}
      <LeftOut listId={listId} imp={imp} />
      {onAnother && (
        <Button variant="outline" className="self-start" onClick={onAnother}>
          <Trans>Import another file</Trans>
        </Button>
      )}
    </div>
  )
}
