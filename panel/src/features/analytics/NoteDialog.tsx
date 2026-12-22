import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useSaveAnnotation } from "@/features/analytics/queries"
import { todayIso } from "@/features/analytics/state"
import type { AnalyticsAnnotation } from "@/lib/api"

export function NoteDialog({
  propertyId,
  note,
  onClose,
}: {
  propertyId: string
  note?: AnalyticsAnnotation
  onClose: () => void
}) {
  const { t } = useLingui()
  const save = useSaveAnnotation(propertyId, note?.id)
  const [from, setFrom] = useState(note?.starts_on ?? todayIso())
  const [to, setTo] = useState(note?.ends_on ?? todayIso())
  const [text, setText] = useState(note?.text ?? "")
  return (
    <PanelDialog
      title={note ? <Trans>Edit note</Trans> : <Trans>Add a note to the chart</Trans>}
      description={<Trans>Everyone who sees this property sees the note, such as a launch or a campaign.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ starts_on: from, ends_on: to || from, text: text.trim() }, { onSuccess: onClose })
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="note-text">
              <Trans>Note</Trans>
            </FieldLabel>
            <Input
              id="note-text"
              autoFocus
              maxLength={300}
              value={text}
              placeholder={t`New pricing page`}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="note-from">
                <Trans context="date range">From</Trans>
              </FieldLabel>
              <Input
                id="note-from"
                type="date"
                required
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value)
                  if (to < e.target.value) setTo(e.target.value)
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="note-to">
                <Trans context="date range">To</Trans>
              </FieldLabel>
              <Input id="note-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
        </FieldGroup>
        <ErrorAlert error={save.error} />
        <SubmitRow
          submit={<Trans>Save</Trans>}
          busy={save.isPending}
          ready={!!from && !!text.trim()}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
