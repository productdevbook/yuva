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
      className={cn("y-cd", className)}
    >
      {title && (
        <div className="y-ch flex-wrap">
          <h2 id={heading} dir="auto">
            {title}
          </h2>
          {count !== undefined && count !== null && <span className="y-n">{count}</span>}
          {action && <span className="y-ac">{action}</span>}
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
    <div className={cn("y-srow", className)}>
      <span className="y-lb" dir="auto">
        {name}
      </span>
      <span className="y-vl break-words">
        {value}
        {hint && <small>{hint}</small>}
      </span>
      {action ? <span className="y-row">{action}</span> : <span />}
    </div>
  )
}

export function ChangeButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="outline" size="sm" {...props}>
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
    <div className={cn("y-li", className)}>
      {lead}
      <span className="y-grow y-col">
        <span className="y-t break-words" dir="auto">
          {title}
        </span>
        {text && <span className="y-sub">{text}</span>}
        {children}
      </span>
      {end && <span className="y-row">{end}</span>}
    </div>
  )
}

export function SwitchRow({
  title,
  text,
  checked,
  disabled,
  onChange,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="y-setr"
      onClick={() => onChange(!checked)}
    >
      <span className="y-grow">
        <b>{title}</b>
        {text && <small>{text}</small>}
      </span>
      <span aria-hidden className="y-sw2" />
    </button>
  )
}

export function OpenCount({ n }: { n: number }) {
  const { i18n } = useLingui()
  const count = i18n.number(n)
  return <Trans>{count} open</Trans>
}
