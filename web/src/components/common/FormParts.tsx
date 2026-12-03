import { Trans } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { Link, type To } from "react-router"

import { colorFor, ErrorLine } from "@/components/common"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { OverflowTabs } from "@/components/common/OverflowTabs"
import { useSaveBarEntry } from "@/components/common/SaveBar"
import { initials } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

export function Page({
  testId,
  width = "full",
  className,
  children,
}: {
  testId?: string
  width?: "full" | "form"
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col gap-4 pb-4 *:mt-0",
        width === "form" ? "[&>:not([data-page-header])]:max-w-190" : "max-w-275",
        className
      )}
      data-testid={testId}
    >
      {children}
    </div>
  )
}

type PageTab = {
  key: string
  to: To
  label: React.ReactNode
  count?: number
  testId?: string
}

export function PageTabs({ items, current, label }: { items: PageTab[]; current: string; label: string }) {
  return <OverflowTabs label={label} current={current} items={items} className="border-b" />
}

export function HeadLink({ to, children, testId }: { to: To; children: React.ReactNode; testId?: string }) {
  return (
    <Link
      to={to}
      className="shrink-0 text-body whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
      data-testid={testId}
    >
      {children}
    </Link>
  )
}

export function mix(color: string, percent: number) {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}

export function Bars({
  values,
  color = "var(--brand)",
  className,
  barClassName,
  fade = 0.45,
  label,
  min = 2,
}: {
  values: number[]
  color?: string
  className?: string
  barClassName?: string
  fade?: number
  label?: string
  min?: number
}) {
  const max = Math.max(1, ...values)
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("flex items-end gap-0.5", className)}
    >
      {values.map((v, i) => (
        <span
          key={i}
          className={cn("flex-1 rounded-t-xs", barClassName)}
          style={{
            height: `max(${min}px, ${(v / max) * 100}%)`,
            backgroundColor: color,
            opacity: i === values.length - 1 ? 1 : fade,
          }}
        />
      ))}
    </span>
  )
}

export function Meter({
  value,
  max,
  color = "var(--brand)",
  className,
}: {
  value: number
  max: number
  color?: string
  className?: string
}) {
  return (
    <span className={cn("flex h-1.5 overflow-hidden rounded-full bg-border", className)} aria-hidden>
      <span
        className="rounded-full"
        style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, backgroundColor: color }}
      />
    </span>
  )
}

export function Face({
  id,
  name,
  online,
  away,
  className,
}: {
  id: string
  name: string
  online?: boolean
  away?: boolean
  className?: string
}) {
  const here = online && !away
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid size-8 shrink-0 place-items-center rounded-full text-tiny font-semibold text-white",
        className
      )}
      style={{ backgroundColor: colorFor(id) }}
    >
      {initials(name)}
      {online !== undefined && (
        <span
          className={cn(
            "absolute -end-px -bottom-px size-3/10 max-h-2.75 min-h-2.25 max-w-2.75 min-w-2.25 rounded-full border-2 border-card",
            here ? "bg-ok" : "bg-input"
          )}
        />
      )}
    </span>
  )
}

export function Section({
  title,
  description,
  action,
  children,
  className,
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  return (
    <SettingsGroup plain title={title} description={description} action={action} className={cn("gap-2", className)}>
      {children}
    </SettingsGroup>
  )
}

export function Card({
  children,
  footer,
  flush,
  tone,
  className,
  ...rest
}: {
  children: React.ReactNode
  footer?: React.ReactNode
  flush?: boolean
  tone?: "danger"
  className?: string
} & Omit<React.ComponentProps<"div">, "children" | "onSubmit">) {
  return (
    <SettingsGroup footer={footer} flush={flush} tone={tone} className={className} {...rest}>
      {children}
    </SettingsGroup>
  )
}

export function FormActions({
  pending,
  saved,
  error,
  disabled,
  label,
}: {
  pending: boolean
  saved?: boolean
  error?: unknown
  disabled?: boolean
  label?: React.ReactNode
}) {
  const inBar = useSaveBarEntry({ enabled: !disabled && !pending, pending })
  if (inBar)
    return (
      <>
        <ErrorLine error={error} className="min-w-0 flex-1" />
        <button type="submit" hidden ref={inBar} tabIndex={-1} aria-hidden />
      </>
    )
  return (
    <>
      <ErrorLine error={error} className="min-w-0 flex-1" />
      {saved && !error && (
        <span className="flex-1 text-body text-muted-foreground" role="status">
          <Trans>Saved</Trans>
        </span>
      )}
      <Button type="submit" variant="ink" size="bar" className="ms-auto" disabled={pending || disabled}>
        {label ?? <Trans>Save</Trans>}
      </Button>
    </>
  )
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: React.ReactNode
  htmlFor?: string
  hint?: React.ReactNode
  error?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p role="alert" className="text-small text-bad">
          {error}
        </p>
      ) : (
        hint && <p className="text-small text-faint">{hint}</p>
      )}
    </div>
  )
}

export function ToggleRow({
  title,
  hint,
  children,
}: {
  title: React.ReactNode
  hint?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <SettingsRow label flush title={title} description={hint}>
      {children}
    </SettingsRow>
  )
}

export function Rows({ children, className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul className={cn("m-0 flex list-none flex-col divide-y divide-hairline p-0", className)} {...props}>
      {children}
    </ul>
  )
}

export function Row({ children, className, ...props }: React.ComponentProps<"li">) {
  return (
    <li className={cn("flex min-h-13 items-center gap-3 py-2.5", className)} {...props}>
      {children}
    </li>
  )
}

export function LinkRow({
  to,
  state,
  children,
  value,
  testId,
}: {
  to: string
  state?: unknown
  children: React.ReactNode
  value?: React.ReactNode
  testId?: string
}) {
  return (
    <li>
      <Link
        to={to}
        state={state}
        className="flex min-h-13 items-center gap-3 py-2.5 transition-colors hover:bg-row-hover"
        data-testid={testId}
      >
        {children}
        {value !== undefined && <span className="shrink-0 text-small whitespace-nowrap text-faint">{value}</span>}
        <ChevronRightIcon className="size-4 shrink-0 text-faint rtl:rotate-180" />
      </Link>
    </li>
  )
}

export function RowText({ title, detail }: { title: React.ReactNode; detail?: React.ReactNode }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="m-0 truncate text-small">{title}</p>
      {detail && <p className="m-0 mt-px truncate text-caption text-faint">{detail}</p>}
    </div>
  )
}

export function StatusTag({
  tone = "muted",
  children,
  ...props
}: { tone?: "muted" | "success" | "warning" | "danger"; children: React.ReactNode } & React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 text-caption font-medium",
        tone === "success"
          ? "text-ok"
          : tone === "warning"
            ? "text-warn"
            : tone === "danger"
              ? "text-bad"
              : "text-muted-foreground"
      )}
      {...props}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  )
}

export function ChoiceSelect<T extends string>({
  id,
  value,
  onChange,
  options,
  label,
  disabled,
  className,
  placeholder,
}: {
  id?: string
  value: T
  onChange: (value: T) => void
  options: readonly (readonly [T, string])[]
  label?: string
  placeholder?: string
  disabled?: boolean
  className?: string
}) {
  const items = Object.fromEntries(options) as Record<T, string>
  return (
    <Select
      value={placeholder && !(value in items) ? null : value}
      items={items}
      onValueChange={(v) => v !== null && onChange(v as T)}
      disabled={disabled}
    >
      <SelectTrigger id={id} aria-label={label} className={cn("max-w-full min-w-0 bg-background", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="min-w-48">
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
