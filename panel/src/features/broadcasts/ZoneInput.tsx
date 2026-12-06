import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { FieldDescription } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useResetState } from "@/hooks/use-reset-state"
import { timeZones } from "@/lib/utils"
import { browserZone, zoneLabel } from "@/lib/zones"

export function ZoneInput({
  id,
  value,
  onChange,
  inboxZone,
  disabled,
}: {
  id: string
  value: string
  onChange: (zone: string) => void
  inboxZone?: string
  disabled?: boolean
}) {
  const { i18n } = useLingui()
  const [text, setText] = useResetState(value, value)
  const [now] = useState(() => new Date())
  const zones = [...new Set([value, ...(inboxZone ? [inboxZone] : []), browserZone(), "UTC", ...timeZones()])]
  return (
    <>
      <Input
        id={id}
        list={`${id}-list`}
        dir="ltr"
        value={text}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value)
          if (zones.includes(e.target.value)) onChange(e.target.value)
        }}
        onBlur={() => setText(value)}
      />
      <datalist id={`${id}-list`}>
        {zones.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
      <FieldDescription>{zoneLabel(value, now, i18n.locale)}</FieldDescription>
    </>
  )
}
