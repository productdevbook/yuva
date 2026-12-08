import { Trans } from "@lingui/react/macro"

import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"

export type Option<T extends string> = { value: T; title: React.ReactNode; hint?: React.ReactNode; disabled?: boolean }

function Line({
  id,
  title,
  hint,
  disabled,
  control,
}: {
  id: string
  title: React.ReactNode
  hint?: React.ReactNode
  disabled?: boolean
  control: React.ReactNode
}) {
  return (
    <div className={cn("flex items-start gap-2.5 text-sm", disabled && "text-muted-foreground")}>
      <span className="mt-0.5 flex">{control}</span>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="font-medium">{title}</span>
        {hint && <span className="ms-1.5 text-[13px] text-muted-foreground">{hint}</span>}
      </label>
    </div>
  )
}

export function RadioList<T extends string>({
  id,
  label,
  value,
  options,
  disabled,
  row,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: Option<T>[]
  disabled?: boolean
  row?: boolean
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={(v) => onChange(v as T)}
      className={cn("gap-1.5", row && "flex flex-wrap gap-x-5")}
    >
      {options.map((o) => (
        <Line
          key={o.value}
          id={`${id}-${o.value}`}
          title={o.title}
          hint={o.hint}
          disabled={disabled || o.disabled}
          control={<RadioGroupItem id={`${id}-${o.value}`} value={o.value} disabled={o.disabled} />}
        />
      ))}
    </RadioGroup>
  )
}

export function CheckLine({
  id,
  title,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string
  title: React.ReactNode
  hint?: React.ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Line
      id={id}
      title={title}
      hint={hint}
      disabled={disabled}
      control={
        <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(on === true)} />
      }
    />
  )
}

export function CheckList<T extends string>({
  id,
  label,
  value,
  options,
  disabled,
  columns,
  onChange,
}: {
  id: string
  label: string
  value: T[]
  options: Option<T>[]
  disabled?: boolean
  columns?: boolean
  onChange: (value: T[]) => void
}) {
  return (
    <div role="group" aria-label={label} className={cn("grid gap-1.5", columns && "gap-x-6 sm:grid-cols-2")}>
      {options.map((o) => (
        <CheckLine
          key={o.value}
          id={`${id}-${o.value}`}
          title={o.title}
          hint={o.hint}
          disabled={disabled || o.disabled}
          checked={value.includes(o.value)}
          onChange={(on) => onChange(on ? [...value, o.value] : value.filter((x) => x !== o.value))}
        />
      ))}
    </div>
  )
}

export function KeyValues({ rows }: { rows: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] sm:grid-cols-[140px_minmax(0,1fr)]">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: (readonly [T, React.ReactNode])[]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex w-max gap-0.5 rounded-lg border bg-muted/60 p-0.5">
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-[26px]",
            v === value && "bg-background font-medium text-foreground shadow-xs"
          )}
          onClick={() => onChange(v)}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

export function Optional() {
  return (
    <span className="font-normal text-muted-foreground">
      <Trans>Optional</Trans>
    </span>
  )
}
