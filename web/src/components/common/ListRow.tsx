import { useLingui } from "@lingui/react/macro"
import { Link, type To } from "react-router"

import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

export type RowCheck = {
  checked: boolean
  selecting: boolean
  name: string
  hidden?: boolean
  onToggle: (range: boolean) => void
}

export function ListRow({
  to,
  onClick,
  check,
  icon,
  identifier,
  title,
  secondary,
  labels,
  meta,
  avatar,
  date,
  sender,
  action,
  variant = "one-line",
  current,
  cursor,
  unread,
  label,
  rowId,
  rowRef,
  depth = 0,
  dim,
  className,
  testId,
}: {
  to?: To
  onClick?: () => void
  check?: RowCheck
  icon?: React.ReactNode
  identifier?: React.ReactNode
  title: React.ReactNode
  secondary?: React.ReactNode
  labels?: React.ReactNode
  meta?: React.ReactNode
  avatar?: React.ReactNode
  date?: React.ReactNode
  sender?: React.ReactNode
  action?: React.ReactNode
  variant?: "one-line" | "two-line" | "queue" | "trail"
  current?: boolean
  cursor?: boolean
  unread?: boolean
  label?: string
  rowId?: string
  rowRef?: React.Ref<HTMLLIElement>
  depth?: number
  dim?: boolean
  className?: string
  testId?: string
}) {
  const { t } = useLingui()
  const two = variant === "two-line"
  const name = check?.name
  if (variant === "queue" || variant === "trail") {
    const queue = variant === "queue"
    const content = queue ? (
      <>
        {icon && <span className={cn("shrink-0", dim && "opacity-55")}>{icon}</span>}
        <span className="flex min-w-0 grow flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                "min-w-0 grow truncate",
                unread === false ? "font-medium text-fg2" : "font-semibold",
                dim && "opacity-55"
              )}
            >
              {sender}
            </span>
            {date && (
              <span className={cn("text-caption whitespace-nowrap tabular-nums", dim && "opacity-55")}>{date}</span>
            )}
          </span>
          <span className={cn("truncate text-small text-fg2", dim && "opacity-55")}>{title}</span>
          {(labels || secondary) && (
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
              {labels}
              {secondary && (
                <span className={cn("truncate text-caption text-faint", dim && "opacity-55")}>{secondary}</span>
              )}
            </span>
          )}
        </span>
      </>
    ) : (
      <>
        <span className="min-w-0 grow truncate text-small">{title}</span>
        {labels}
      </>
    )
    const cls = cn(
      "flex min-w-0 grow gap-2.5 text-start text-fg2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
      queue ? "items-start py-2.5 ps-1 pe-4" : "items-center py-1.5 ps-10 pe-4"
    )
    return (
      <li
        ref={rowRef}
        className={cn(
          "group/row flex w-full min-w-0 items-stretch transition-colors duration-120 hover:bg-row-hover data-current:bg-row-selected data-cursor:bg-row-hover data-cursor:shadow-cursor data-selected:bg-row-selected",
          queue && "ps-1.5",
          className
        )}
        data-current={current || undefined}
        data-cursor={cursor || undefined}
        data-row-id={rowId}
        data-selected={check?.checked || undefined}
        data-testid={testId}
      >
        {check && (
          <span className={cn("flex items-start pt-2", check.hidden && "invisible")}>
            <span className="flex size-6 items-center justify-center">
              <Checkbox
                tone="ink"
                checked={check.checked}
                onCheckedChange={(_, d) => check.onToggle("shiftKey" in d.event && !!d.event.shiftKey)}
                aria-label={t`Select ${name}`}
                data-testid="row-check"
              />
            </span>
          </span>
        )}
        {to !== undefined ? (
          <Link to={to} onClick={onClick} aria-label={label} aria-current={current || undefined} className={cls}>
            {content}
          </Link>
        ) : (
          <button
            type="button"
            onClick={onClick}
            aria-label={label}
            aria-current={current || undefined}
            className={cls}
          >
            {content}
          </button>
        )}
        {action && <span className="flex shrink-0 items-start pt-1.5 pe-2">{action}</span>}
      </li>
    )
  }
  const body = two ? (
    <>
      {icon && <span className="flex size-4 shrink-0 items-center justify-center self-start pt-0.5">{icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-small", unread ? "font-medium" : "text-fg2")}>
            {sender}
          </span>
          {labels && <span className="flex shrink-0 items-center gap-1.5 phone:hidden">{labels}</span>}
          {meta && <span className="shrink-0 text-caption text-muted-foreground">{meta}</span>}
          {avatar && <span className="shrink-0 phone:hidden">{avatar}</span>}
          {date && (
            <span className="shrink-0 text-caption whitespace-nowrap text-muted-foreground tabular-nums">{date}</span>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-2 text-small">
          <span className={cn("shrink truncate", unread ? "font-medium text-foreground" : "text-fg2")}>{title}</span>
          {secondary && <span className="min-w-0 flex-1 truncate text-muted-foreground">{secondary}</span>}
        </span>
      </span>
    </>
  ) : (
    <>
      {icon && <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>}
      {identifier && (
        <span className="shrink-0 text-caption text-muted-foreground tabular-nums phone:hidden">{identifier}</span>
      )}
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className={cn("min-w-0 shrink truncate font-medium", unread === false && "font-normal text-fg2")}>
          {title}
        </span>
        {secondary && <span className="min-w-0 flex-1 truncate text-muted-foreground phone:hidden">{secondary}</span>}
      </span>
      {labels && <span className="flex shrink-0 items-center gap-1.5 phone:hidden">{labels}</span>}
      {meta && <span className="shrink-0 text-caption text-muted-foreground">{meta}</span>}
      {avatar && <span className="flex size-4.5 shrink-0 items-center phone:hidden">{avatar}</span>}
      {date && (
        <span className="min-w-14 shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums phone:min-w-0">
          {date}
        </span>
      )}
    </>
  )
  const inner = cn(
    "flex min-w-0 flex-1 items-center gap-2.5 self-stretch px-4 text-start text-small outline-none phone:px-3",
    check && "ps-1 phone:ps-1"
  )
  const indent = depth ? { paddingInlineStart: `${(check ? 4 : 16) + depth * 20}px` } : undefined
  return (
    <li
      ref={rowRef}
      className={cn(
        "group/row relative flex min-w-0 items-center border-b border-hairline bg-background transition-colors duration-120 hover:bg-row-hover has-focus-visible:bg-row-hover data-current:bg-row-hover data-cursor:bg-row-hover data-cursor:shadow-cursor data-selected:bg-row-selected",
        two ? "min-h-14" : "h-9",
        className
      )}
      data-current={current || undefined}
      data-cursor={cursor || undefined}
      data-row-id={rowId}
      data-selected={check?.checked || undefined}
      data-testid={testId}
    >
      {check && (
        <span className={cn("ms-1.5 flex size-6 shrink-0 items-center justify-center", check.hidden && "invisible")}>
          <Checkbox
            tone="ink"
            checked={check.checked}
            onCheckedChange={(_, d) => check.onToggle("shiftKey" in d.event && !!d.event.shiftKey)}
            aria-label={t`Select ${name}`}
            data-testid="row-check"
          />
        </span>
      )}
      {to !== undefined ? (
        <Link
          to={to}
          onClick={onClick}
          aria-label={label}
          aria-current={current || undefined}
          className={inner}
          style={indent}
        >
          {body}
        </Link>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          aria-current={current || undefined}
          className={inner}
          style={indent}
        >
          {body}
        </button>
      ) : (
        <div className={inner} style={indent}>
          {body}
        </div>
      )}
      {action && <span className="flex shrink-0 items-center pe-2 phone:pe-1.5">{action}</span>}
    </li>
  )
}
