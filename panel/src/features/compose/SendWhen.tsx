import { Trans, useLingui } from "@lingui/react/macro"
import { Suspense, useState } from "react"

import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { lazy } from "@/lib/lazy"

const PickTimeDialog = lazy(() => import("@/components/SendLater").then((m) => ({ default: m.PickTimeDialog })))

const MINUTE = 60_000

function morning(base: Date, days: number) {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  d.setHours(8, 0, 0, 0)
  return d
}

function useTimes() {
  const [times] = useState(() => {
    const now = new Date()
    const later = new Date(Math.ceil((now.getTime() + 180 * MINUTE) / (15 * MINUTE)) * 15 * MINUTE)
    const tomorrow = morning(now, 1)
    const monday = morning(now, (8 - now.getDay()) % 7 || 7)
    return {
      later: later.toDateString() === now.toDateString() ? later : undefined,
      tomorrow,
      monday: monday.getTime() === tomorrow.getTime() ? undefined : monday,
    }
  })
  return times
}

export function SendWhen({ at, onChange }: { at: Date | null; onChange: (at: Date | null) => void }) {
  const { t, i18n } = useLingui()
  const times = useTimes()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<Date | null>(null)
  const format = (d: Date, weekday?: "short") =>
    new Intl.DateTimeFormat(i18n.locale, { weekday, hour: "2-digit", minute: "2-digit" }).format(d)
  const full = (d: Date) => new Intl.DateTimeFormat(i18n.locale, { dateStyle: "medium", timeStyle: "short" }).format(d)
  const options: [string, string, string, Date | undefined][] = [
    ["now", t`Send now`, "", undefined],
    ["later", t`Later today`, times.later ? format(times.later) : "", times.later],
    ["tomorrow", t`Tomorrow morning`, format(times.tomorrow, "short"), times.tomorrow],
    ["monday", t`Monday morning`, times.monday ? format(times.monday, "short") : "", times.monday],
  ]
  const value = !at ? "now" : (options.find(([, , , d]) => d && d.getTime() === at.getTime())?.[0] ?? "pick")
  return (
    <>
      <RadioGroup
        aria-label={t`When to send`}
        value={value}
        onValueChange={(v) => {
          if (v === "pick") return setPicking(true)
          onChange(options.find(([key]) => key === v)?.[3] ?? null)
        }}
      >
        {options.map(
          ([key, label, hint, d]) =>
            (key === "now" || d) && (
              <div key={key} className="flex items-start gap-2.5">
                <RadioGroupItem id={`send-${key}`} value={key} className="mt-0.5" />
                <Label htmlFor={`send-${key}`} className="flex flex-col items-start gap-0 font-normal">
                  {label}
                  {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
                </Label>
              </div>
            )
        )}
        <div className="flex items-start gap-2.5">
          <RadioGroupItem id="send-pick" value="pick" className="mt-0.5" />
          <Label htmlFor="send-pick" className="flex flex-col items-start gap-0 font-normal">
            <Trans>Pick a time…</Trans>
            <span className="text-xs text-muted-foreground">
              {value === "pick" && picked ? full(picked) : t`up to 366 days ahead`}
            </span>
          </Label>
        </div>
      </RadioGroup>
      {picking && (
        <Suspense fallback={null}>
          <PickTimeDialog
            title={<Trans>Send later</Trans>}
            confirm={<Trans>Choose</Trans>}
            initial={at ?? undefined}
            onPick={(d) => {
              setPicked(d)
              onChange(d)
            }}
            onClose={() => setPicking(false)}
          />
        </Suspense>
      )}
    </>
  )
}
