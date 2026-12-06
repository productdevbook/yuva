import { Trans } from "@lingui/react/macro"

import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import { FieldRow, ManyField, SwitchField, TextField } from "@/features/settings/inputs"
import type { TabProps } from "@/features/settings/products/ChatTab"
import { useEnumText, WEEKDAYS } from "@/lib/enums"

export function HoursTab({ d, set, locked }: TabProps) {
  const text = useEnumText()
  return (
    <>
      <SwitchField
        id="inbox-hours"
        label={<Trans>Appear online only in business hours</Trans>}
        hint={
          d.hoursOn ? (
            <Trans>Outside them the product counts as closed.</Trans>
          ) : (
            <Trans>The product always counts as open.</Trans>
          )
        }
        disabled={locked}
        checked={d.hoursOn}
        onChange={(hoursOn) => set({ hoursOn })}
      />
      {d.hoursOn && (
        <>
          <ManyField
            id="inbox-days"
            label={<Trans>Days</Trans>}
            hint={d.days.length === 0 && <Trans>No days picked: the product counts as closed all week.</Trans>}
            disabled={locked}
            value={d.days}
            options={WEEKDAYS.map((x) => [x, text.weekday[x]] as const)}
            onChange={(days) => set({ days })}
          />
          <div className="grid grid-cols-2 gap-4">
            <TextField
              id="inbox-open"
              type="time"
              label={<Trans>Opens</Trans>}
              disabled={locked}
              value={d.start}
              onChange={(start) => set({ start })}
            />
            <TextField
              id="inbox-close"
              type="time"
              label={<Trans>Closes</Trans>}
              disabled={locked}
              value={d.end}
              onChange={(end) => set({ end })}
            />
          </div>
        </>
      )}
      <FieldRow id="inbox-zone" label={<Trans>Time zone</Trans>}>
        <ZoneInput id="inbox-zone" value={d.zone} disabled={locked} onChange={(zone) => set({ zone })} />
      </FieldRow>
    </>
  )
}
