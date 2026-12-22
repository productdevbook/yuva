import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { FactRow } from "@/components/FactsCard"
import { CardIntro } from "@/components/SettingsCard"
import { CheckLine } from "@/components/SettingsBlocks"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import { ClosedDays } from "@/features/settings/products/ClosedDays"
import { FieldRow } from "@/features/settings/inputs"
import { problems, type DayHours } from "@/features/settings/products/draft"
import { ProductCard, type CardDraft } from "@/features/settings/products/ProductCard"
import { useEnumText } from "@/lib/enums"
import { cn } from "@/lib/utils"
import { zoneLabel } from "@/lib/zones"

function DayRow({ x, onChange }: { x: DayHours; onChange: (next: DayHours) => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const day = text.weekday[x.day]
  const bad = x.on && (!x.start || !x.end || x.start >= x.end)
  return (
    <div
      className={cn(
        "grid items-center gap-x-3 gap-y-1 sm:grid-cols-[9rem_1fr]",
        x.on ? "grid-cols-1" : "grid-cols-[7.5rem_1fr]"
      )}
    >
      <label htmlFor={`day-${x.day}`} className="flex items-center gap-2.5 text-sm font-medium max-sm:min-h-10">
        <Checkbox id={`day-${x.day}`} checked={x.on} onCheckedChange={(on) => onChange({ ...x, on: on === true })} />
        {day}
      </label>
      {x.on ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="time"
            aria-label={t`${day} opens`}
            className="w-32"
            value={x.start}
            aria-invalid={bad || undefined}
            onChange={(e) => onChange({ ...x, start: e.target.value })}
          />
          <span aria-hidden className="text-muted-foreground">
            –
          </span>
          <Input
            type="time"
            aria-label={t`${day} closes`}
            className="w-32"
            value={x.end}
            aria-invalid={bad || undefined}
            onChange={(e) => onChange({ ...x, end: e.target.value })}
          />
        </div>
      ) : (
        <span className="text-[13px] text-muted-foreground">
          <Trans>Closed</Trans>
        </span>
      )}
    </div>
  )
}

export function HoursCards({ draft }: { draft: CardDraft }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { d, setD, inbox, locked } = draft
  const name = inbox.name
  const [now] = useState(() => new Date())
  const zone = zoneLabel(inbox.timezone, now, i18n.locale)
  const bad = problems(d)
  return (
    <>
      <CardIntro>
        {inbox.business_hours.enabled ? (
          <Trans>
            {name} counts as open only in the hours below ({zone}); outside them the chat window says you are away and
            automatic assignment waits.
          </Trans>
        ) : inbox.business_hours.closures?.length ? (
          <Trans>
            {name} counts as open except on its closed days; then the chat window says you are away and automatic
            assignment waits.
          </Trans>
        ) : (
          <Trans>{name} always counts as open; the chat window never says you are away.</Trans>
        )}
      </CardIntro>
      <ProductCard
        draft={draft}
        keys={["hoursOn", "week"]}
        title={<Trans>Office hours</Trans>}
        text={<Trans>The days and hours {name} appears open to customers.</Trans>}
        note={<Trans>Closing must be after opening.</Trans>}
        facts={[
          [t`Appear online only in office hours`, d.hoursOn ? t`Yes` : t`No`],
          ...(d.hoursOn
            ? d.week.map((x): FactRow => [text.weekday[x.day], x.on ? `${x.start} – ${x.end}` : t`Closed`])
            : []),
        ]}
      >
        <CheckLine
          id="inbox-hours"
          title={<Trans>Appear online only in office hours</Trans>}
          hint={<Trans>Outside them the product counts as closed.</Trans>}
          checked={d.hoursOn}
          onChange={(hoursOn) => setD((x) => ({ ...x, hoursOn }))}
        />
        {d.hoursOn && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              <Trans>Days</Trans>
            </span>
            {d.week.map((x) => (
              <DayRow
                key={x.day}
                x={x}
                onChange={(next) => setD((p) => ({ ...p, week: p.week.map((y) => (y.day === next.day ? next : y)) }))}
              />
            ))}
            {bad.week && (
              <p className="text-[13px] text-destructive">
                <Trans>Every open day needs a closing time after its opening time.</Trans>
              </p>
            )}
            {d.week.every((x) => !x.on) && (
              <p className="text-[13px] text-muted-foreground">
                <Trans>No days picked: the product counts as closed all week.</Trans>
              </p>
            )}
          </div>
        )}
      </ProductCard>
      <ClosedDays inbox={inbox} zoneName={zone} locked={locked} />
      <ProductCard
        draft={draft}
        keys={["zone"]}
        title={<Trans>Time zone</Trans>}
        text={<Trans>Opening and closing times are read in this zone.</Trans>}
        note={<Trans>Pick a zone from the list; you can search by city.</Trans>}
        facts={[[t`Time zone`, zone]]}
      >
        <FieldRow id="inbox-zone" label={<span className="sr-only">{<Trans>Time zone</Trans>}</span>}>
          <div className="max-w-sm">
            <ZoneInput id="inbox-zone" value={d.zone} onChange={(zone) => setD((x) => ({ ...x, zone }))} />
          </div>
        </FieldRow>
      </ProductCard>
    </>
  )
}
