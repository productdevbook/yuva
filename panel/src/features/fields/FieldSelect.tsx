import { useLingui } from "@lingui/react/macro"

import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const NONE = ""

export function FieldSelect({
  options,
  value,
  onValue,
  ...common
}: {
  options: string[]
  value: unknown
  onValue: (v: string | null) => void
  id: string
  "aria-label"?: string
  "aria-invalid"?: boolean
  disabled?: boolean
  ref?: React.Ref<HTMLButtonElement>
}) {
  const { t } = useLingui()
  return (
    <Select
      items={[{ value: NONE, label: t`Not set` }, ...options.map((o) => ({ value: o, label: o }))]}
      value={typeof value === "string" ? value : NONE}
      onValueChange={(v) => onValue(v || null)}
    >
      <SelectTrigger {...common} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={NONE}>{t`Not set`}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
