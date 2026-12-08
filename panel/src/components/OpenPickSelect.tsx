import { useEffect, useRef } from "react"

import type { PickSelectProps } from "@/components/PickSelect"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export function OpenPickSelect({ id, label, value, options, onChange, placeholder, disabled }: PickSelectProps) {
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => trigger.current?.focus(), [])
  return (
    <Select
      defaultOpen
      items={options.map(([v, l]) => ({ value: v, label: l }))}
      value={value || null}
      disabled={disabled}
      onValueChange={(v) => v !== null && onChange(v)}
    >
      <SelectTrigger ref={trigger} id={id} aria-label={label} className="w-full min-w-0">
        <SelectValue placeholder={placeholder} className="truncate" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
