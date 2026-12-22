import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export type Dates = { from: string; to: string }

export function DatesDialog({
  title,
  initial,
  max,
  longest = 400,
  onPick,
  onClose,
}: {
  title: React.ReactNode
  initial: Dates
  max: string
  longest?: number
  onPick: (dates: Dates) => void
  onClose: () => void
}) {
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
  const tooLong = days > longest
  return (
    <PanelDialog title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          onPick({ from, to })
          onClose()
        }}
      >
        <FieldGroup>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="dates-from">
                <Trans context="date range">From</Trans>
              </FieldLabel>
              <Input
                id="dates-from"
                type="date"
                autoFocus
                required
                max={max}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="dates-to">
                <Trans context="date range">To</Trans>
              </FieldLabel>
              <Input
                id="dates-to"
                type="date"
                required
                min={from}
                max={max}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
          {tooLong && (
            <FieldError>
              <Trans>Pick at most {longest} days.</Trans>
            </FieldError>
          )}
        </FieldGroup>
        <SubmitRow submit={<Trans>Show</Trans>} ready={days >= 1 && !tooLong} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
