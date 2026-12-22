import { Trans, useLingui } from "@lingui/react/macro"
import { useId } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function SettingCard({
  title,
  count,
  action,
  label,
  className,
  children,
}: {
  title?: React.ReactNode
  count?: React.ReactNode
  action?: React.ReactNode
  label?: string
  className?: string
  children?: React.ReactNode
}) {
  const heading = useId()
  return (
    <section
      aria-label={title ? undefined : label}
      aria-labelledby={title ? heading : undefined}
      className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card [&>*+*]:border-t", className)}
    >
      {title && (
        <div className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2">
          <h2 id={heading} className="text-base leading-[22px] font-semibold" dir="auto">
            {title}
          </h2>
          {count !== undefined && count !== null && <span className="text-[13px] text-ink-quiet">{count}</span>}
          {action && <span className="ms-auto flex items-center gap-2">{action}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

export function SettingRow({
  name,
  value,
  hint,
  action,
  className,
}: {
  name: React.ReactNode
  value?: React.ReactNode
  hint?: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "grid min-h-14 grid-cols-[200px_minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 max-lg:grid-cols-[160px_minmax(0,1fr)_auto] max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-1",
        className
      )}
    >
      <span className="font-medium max-sm:col-span-full" dir="auto">
        {name}
      </span>
      <div className="min-w-0 break-words">
        {value}
        {hint && <small className="block text-[13px] leading-5 text-ink-quiet">{hint}</small>}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : <span />}
    </div>
  )
}

export function ChangeButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="outline" size="sm" className="max-sm:min-h-9" {...props}>
      {children}
    </Button>
  )
}

export function SettingLine({
  title,
  text,
  lead,
  end,
  className,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  lead?: React.ReactNode
  end?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div className={cn("flex min-h-[52px] min-w-0 items-center gap-3 px-4 py-2", className)}>
      {lead}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium break-words" dir="auto">
          {title}
        </span>
        {text && <span className="text-[13px] leading-[18px] text-ink-quiet">{text}</span>}
        {children}
      </div>
      {end && <div className="flex shrink-0 items-center gap-2">{end}</div>}
    </div>
  )
}

export function OpenCount({ n }: { n: number }) {
  const { i18n } = useLingui()
  const count = i18n.number(n)
  return <Trans>{count} open</Trans>
}
