import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

export const compactFields =
  "[&_[data-slot=input]]:h-8 [&_[data-slot=select-trigger]]:h-8 [&_[data-slot=native-select]]:h-8 [&_[data-slot=label]]:text-small"

export function SettingsGroup({
  title,
  description,
  action,
  footer,
  tone,
  flush,
  plain,
  onSubmit,
  className,
  testId,
  children,
  ...rest
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  footer?: React.ReactNode
  tone?: "danger"
  flush?: boolean
  plain?: boolean
  onSubmit?: () => void
  className?: string
  testId?: string
  children?: React.ReactNode
} & Omit<React.ComponentProps<"div">, "children" | "title" | "onSubmit">) {
  const box = plain ? (
    children
  ) : (
    <div
      className={cn(
        "flex min-w-0 flex-col border-y border-hairline",
        tone === "danger" && "border-bad/30",
        compactFields,
        className
      )}
      data-testid={title || description || action || onSubmit ? undefined : testId}
      {...(title || description || action || onSubmit ? {} : rest)}
    >
      <div className={cn(flush ? "flex flex-col divide-y divide-hairline" : "flex flex-col gap-5 py-4")}>
        {children}
      </div>
      {footer && (
        <div className="flex flex-wrap items-center gap-3 border-t border-hairline py-3 [&:not(:has(>:not([hidden])))]:hidden">
          {footer}
        </div>
      )}
    </div>
  )
  const head = (title || description || action) && (
    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-40 flex-1 flex-col gap-0.5">
        {title && <h2 className={cn("m-0 text-body font-medium", tone === "danger" && "text-bad")}>{title}</h2>}
        {description && <p className="m-0 text-caption text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
  if (!head && !onSubmit) return plain ? <div className={cn("flex min-w-0 flex-col gap-3", className)}>{box}</div> : box
  const outer = cn("flex min-w-0 flex-col", plain ? cn("gap-3", className) : "gap-2.5")
  if (onSubmit)
    return (
      <form
        className={outer}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        data-testid={testId}
        {...(rest as React.ComponentProps<"form">)}
      >
        {head}
        {box}
      </form>
    )
  return (
    <section className={outer} data-testid={testId} {...rest}>
      {head}
      {box}
    </section>
  )
}

export function SettingsRow({
  title,
  description,
  htmlFor,
  label,
  flush,
  fill,
  className,
  testId,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  htmlFor?: string
  label?: boolean
  flush?: boolean
  fill?: boolean
  className?: string
  testId?: string
  children?: React.ReactNode
}) {
  const text = (
    <span
      className={cn(
        "flex min-w-0 flex-col gap-0.5",
        fill ? "w-50 shrink-0 phone:w-full" : "flex-1 phone:basis-control"
      )}
    >
      {htmlFor && !label ? (
        <Label htmlFor={htmlFor} className="block text-small font-medium">
          {title}
        </Label>
      ) : (
        <span className="text-small font-medium">{title}</span>
      )}
      {description && <span className="text-caption font-normal text-muted-foreground">{description}</span>}
    </span>
  )
  const cls = cn(
    "flex min-w-0 gap-x-3 gap-y-2 phone:flex-wrap",
    fill ? "items-start" : "items-center",
    !flush && "min-h-14 py-2.5",
    className
  )
  const control =
    children &&
    (fill ? (
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 phone:basis-full">{children}</span>
    ) : (
      <span className="flex max-w-full min-w-0 shrink-0 items-center gap-2">{children}</span>
    ))
  if (label)
    return (
      <Label htmlFor={htmlFor} className={cn(cls, "font-normal")} data-testid={testId}>
        {text}
        {control}
      </Label>
    )
  return (
    <div className={cls} data-testid={testId}>
      {text}
      {control}
    </div>
  )
}

export function SettingsList({
  label,
  className,
  testId,
  children,
}: {
  label?: string
  className?: string
  testId?: string
  children: React.ReactNode
}) {
  return (
    <ul
      aria-label={label}
      className={cn("m-0 -mx-4 flex list-none flex-col border-t border-hairline p-0 phone:-mx-3", className)}
      data-testid={testId}
    >
      {children}
    </ul>
  )
}
