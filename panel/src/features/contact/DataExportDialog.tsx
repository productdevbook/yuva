import { Trans, useLingui } from "@lingui/react/macro"
import { DownloadIcon, Trash2Icon } from "lucide-react"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PanelDialog } from "@/components/PanelDialog"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { dataExportUnfinished, useDataExportActions, useDataExports } from "@/features/contact/dataExports"
import { ApiError, type ContactDataExport, type ContactDataExportCreate } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatBytes, formatDateTime } from "@/lib/format"

function ExportRow({
  e,
  busy,
  onRetry,
  onDelete,
}: {
  e: ContactDataExport
  busy: boolean
  onRetry: () => void
  onDelete: () => void
}) {
  const { t, i18n } = useLingui()
  const created = formatDateTime(e.created_at, i18n.locale)
  const expires = formatDateTime(e.expires_at, i18n.locale)
  const retry = e.error === "too_large" && e.include_attachments
  const holds = [
    e.include_attachments ? t`with attachments` : t`without attachments`,
    e.include_internal_notes && t`with internal notes`,
  ]
  return (
    <Item role="listitem" variant="outline" size="sm">
      <ItemContent className="min-w-0">
        <ItemTitle>
          {dataExportUnfinished(e) ? (
            <>
              <Spinner aria-hidden />
              <Trans>Preparing</Trans>
            </>
          ) : e.status === "failed" ? (
            <Trans>Failed</Trans>
          ) : (
            [created, formatBytes(e.size_bytes ?? 0, i18n.locale)].join(" · ")
          )}
        </ItemTitle>
        <ItemDescription className="line-clamp-none">{holds.filter(Boolean).join(" · ")}</ItemDescription>
        {e.status === "failed" ? (
          <p className="text-destructive">
            {retry ? (
              <Trans>The files are too large. Export without attachments.</Trans>
            ) : e.error === "too_large" ? (
              <Trans>The file is too large.</Trans>
            ) : (
              <Trans>The export failed on the server.</Trans>
            )}
          </p>
        ) : (
          <ItemDescription className="line-clamp-none">
            {e.status === "done" ? (
              <Trans>Expires {expires}</Trans>
            ) : (
              <Trans>You can close this; the file stays for 7 days.</Trans>
            )}
          </ItemDescription>
        )}
        {retry && (
          <Button
            variant="outline"
            size="sm"
            className="mt-1 self-start"
            focusableWhenDisabled
            disabled={busy}
            onClick={onRetry}
          >
            <Trans>Export without attachments</Trans>
          </Button>
        )}
      </ItemContent>
      <ItemActions>
        {e.status === "done" && (
          <Button variant="outline" size="sm" nativeButton={false} render={<a href={e.download_url} download />}>
            <DownloadIcon data-icon="inline-start" />
            <Trans>Download</Trans>
          </Button>
        )}
        <IconButton label={t`Delete`} disabled={busy} onClick={onDelete}>
          <Trash2Icon />
        </IconButton>
      </ItemActions>
    </Item>
  )
}

export function DataExports({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  const list = useDataExports(contactId)
  const { create, remove } = useDataExportActions(contactId)
  const [notes, setNotes] = useState(false)
  const [attachments, setAttachments] = useState(true)
  const [confirm, dialog] = useConfirm()
  const items = list.data?.items
  const rows = items?.filter((e, i) => i === 0 || e.status !== "failed") ?? []
  const asking = !!items && !items.some(dataExportUnfinished)
  const busy = create.isPending || remove.isPending
  const closeButton = useRef<HTMLButtonElement>(null)
  const start = (body: ContactDataExportCreate) => {
    if (busy) return
    const from = document.activeElement
    create.mutate(body, {
      onSuccess: () => {
        const now = document.activeElement
        if (now === from || now === document.body) closeButton.current?.focus()
      },
    })
  }
  const full = create.error instanceof ApiError && create.error.status === 429
  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        start({ include_internal_notes: notes, include_attachments: attachments })
      }}
    >
      {list.isPending && <RowSkeletons count={1} />}
      <div aria-live="polite" className="max-h-72 overflow-y-auto empty:hidden">
        {rows.length > 0 && (
          <ItemGroup>
            {rows.map((e) => (
              <ExportRow
                key={e.id}
                e={e}
                busy={busy}
                onRetry={() => start({ include_internal_notes: e.include_internal_notes, include_attachments: false })}
                onDelete={() =>
                  confirm({
                    title: <Trans>Delete</Trans>,
                    description: <Trans>The files are gone for everyone.</Trans>,
                    confirm: <Trans>Delete</Trans>,
                    run: () => remove.mutate(e.id),
                  })
                }
              />
            ))}
          </ItemGroup>
        )}
      </div>
      {asking && (
        <FieldGroup className="gap-3">
          <Field orientation="horizontal">
            <Checkbox id="export-notes" checked={notes} onCheckedChange={(on) => setNotes(on === true)} />
            <FieldLabel htmlFor="export-notes">
              <Trans>Include internal notes</Trans>
            </FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id="export-attachments"
              checked={attachments}
              onCheckedChange={(on) => setAttachments(on === true)}
            />
            <FieldLabel htmlFor="export-attachments">
              <Trans>Include attachments</Trans>
            </FieldLabel>
          </Field>
        </FieldGroup>
      )}
      {full && (
        <FieldError>
          <Trans>Three exports are already running in this workspace. Try again when one finishes.</Trans>
        </FieldError>
      )}
      <ErrorAlert error={list.error} onRetry={() => void list.refetch()} />
      <ErrorAlert error={(full ? null : create.error) ?? remove.error} />
      <DialogFooter>
        <Button ref={closeButton} type="button" variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
        {asking && (
          <Button type="submit" focusableWhenDisabled disabled={busy} className="aria-disabled:opacity-50">
            {create.isPending && <Spinner data-icon="inline-start" />}
            <Trans>Export</Trans>
          </Button>
        )}
      </DialogFooter>
      {dialog}
    </form>
  )
}

export function DataExportDialog({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  return (
    <PanelDialog
      title={<Trans>Export data</Trans>}
      description={<Trans>A ZIP file with everything you hold about this person.</Trans>}
      className="sm:max-w-md"
      onClose={onClose}
    >
      <DataExports contactId={contactId} onClose={onClose} />
    </PanelDialog>
  )
}
