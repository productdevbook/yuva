import { Trans } from "@lingui/react/macro"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { CheckLine } from "@/components/SettingsBlocks"
import { SubmitRow } from "@/components/SubmitRow"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { isPrinted, isTeamOnly } from "@/features/conversation/print/printed"
import { PrintSheet } from "@/features/conversation/print/PrintSheet"
import type { ThreadData } from "@/features/conversation/useThread"

export function PrintDialog({
  title,
  thread: { messages, shown },
  ctx,
  onClose,
}: {
  title: string
  thread: ThreadData
  ctx: ThreadContext
  onClose: () => void
}) {
  const [notes, setNotes] = useState(false)
  const [printing, setPrinting] = useState(false)
  const { data, error, hasNextPage, isFetchingNextPage, fetchNextPage, refetch } = messages
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !error) void fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, error, fetchNextPage])
  const loaded = !!data && !hasNextPage
  const loading = !loaded && !error
  return (
    <PanelDialog
      title={<Trans>Print</Trans>}
      description={
        <Trans>
          The subject, the people and every message, without the panel around them. Quoted text is left out. To keep a
          PDF, choose it as the printer.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (loaded) setPrinting(true)
        }}
      >
        <CheckLine
          id="print-notes"
          title={<Trans>Include team notes</Trans>}
          hint={<Trans>Notes and forwards that only your team sees.</Trans>}
          checked={notes}
          disabled={printing || (loaded && !shown.some(isTeamOnly))}
          onChange={setNotes}
        />
        {loading && (
          <p role="status" className="text-sm text-muted-foreground">
            <Trans>Loading all messages…</Trans>
          </p>
        )}
        {!loaded && <ErrorAlert error={error} onRetry={() => void (data ? fetchNextPage() : refetch())} />}
        <SubmitRow submit={<Trans>Print</Trans>} busy={loading || printing} ready={loaded} onCancel={onClose} />
      </form>
      {printing && (
        <PrintSheet
          title={title}
          ctx={ctx}
          items={shown.filter((m) => isPrinted(m) || (notes && isTeamOnly(m)))}
          onDone={onClose}
        />
      )}
    </PanelDialog>
  )
}
