import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

const MINUTE = 60_000
const MAX_AHEAD = 366 * 24 * 60 * MINUTE

function morning(base: Date, addDays: number) {
  const d = new Date(base)
  d.setDate(d.getDate() + addDays)
  d.setHours(8, 0, 0, 0)
  return d
}

function sendTimes(now: Date) {
  const later = new Date(Math.ceil((now.getTime() + 180 * MINUTE) / (15 * MINUTE)) * 15 * MINUTE)
  const tomorrow = morning(now, 1)
  const monday = morning(now, (8 - now.getDay()) % 7 || 7)
  return {
    later: later.toDateString() === now.toDateString() ? later : undefined,
    tomorrow,
    monday: monday.getTime() === tomorrow.getTime() ? undefined : monday,
  }
}

function inputDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

export function SendLaterItems({ onPick, onCustom }: { onPick: (at: Date) => void; onCustom: () => void }) {
  const { i18n, t } = useLingui()
  const [times] = useState(() => sendTimes(new Date()))
  const format = (at: Date, weekday?: "short") =>
    new Intl.DateTimeFormat(i18n.locale, { weekday, hour: "2-digit", minute: "2-digit" }).format(at)
  const rows: [string, string, Date | undefined][] = [
    [t`Later today`, times.later ? format(times.later) : "", times.later],
    [t`Tomorrow morning`, format(times.tomorrow, "short"), times.tomorrow],
    [t`Monday morning`, times.monday ? format(times.monday, "short") : "", times.monday],
  ]
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>
        <Trans>Send later</Trans>
      </DropdownMenuLabel>
      {rows.map(
        ([label, detail, at]) =>
          at && (
            <DropdownMenuItem key={label} onClick={() => onPick(at)}>
              {label}
              <DropdownMenuShortcut>{detail}</DropdownMenuShortcut>
            </DropdownMenuItem>
          )
      )}
      <DropdownMenuItem onClick={onCustom}>
        <Trans>Pick a time…</Trans>
      </DropdownMenuItem>
    </DropdownMenuGroup>
  )
}

export function PickTimeDialog({
  title,
  confirm,
  initial,
  onPick,
  onClose,
}: {
  title: React.ReactNode
  confirm: React.ReactNode
  initial?: Date
  onPick: (at: Date) => void
  onClose: () => void
}) {
  const [bounds] = useState(() => {
    const now = new Date()
    return {
      start: inputDate(initial && initial > now ? initial : morning(now, 1)),
      min: inputDate(now).date,
      max: inputDate(new Date(now.getTime() + MAX_AHEAD)).date,
    }
  })
  const [date, setDate] = useState(bounds.start.date)
  const [time, setTime] = useState(bounds.start.time)
  const [problem, setProblem] = useState<"soon" | "far" | null>(null)
  const submit = () => {
    const at = new Date(`${date}T${time}`)
    const ahead = at.getTime() - Date.now()
    if (Number.isNaN(ahead) || ahead < MINUTE) return setProblem("soon")
    if (ahead > MAX_AHEAD) return setProblem("far")
    onPick(at)
    onClose()
  }
  return (
    <PanelDialog title={title} onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <FieldGroup className="flex-row">
          <Field data-invalid={!!problem || undefined}>
            <FieldLabel htmlFor="pick-date">
              <Trans>Date</Trans>
            </FieldLabel>
            <Input
              id="pick-date"
              type="date"
              required
              min={bounds.min}
              max={bounds.max}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={!!problem || undefined}
            />
          </Field>
          <Field data-invalid={!!problem || undefined}>
            <FieldLabel htmlFor="pick-time">
              <Trans>Time</Trans>
            </FieldLabel>
            <Input
              id="pick-time"
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-invalid={!!problem || undefined}
            />
          </Field>
        </FieldGroup>
        {problem && (
          <FieldError>
            {problem === "soon" ? (
              <Trans>Pick a time at least a minute from now.</Trans>
            ) : (
              <Trans>Pick a time within a year.</Trans>
            )}
          </FieldError>
        )}
        <SubmitRow submit={confirm} ready={!!date && !!time} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
