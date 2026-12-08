import { Trans } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { useId, useState } from "react"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useErrorText } from "@/lib/errors"
import { useUnsaved } from "@/lib/unsaved"
import { cn } from "@/lib/utils"

type Tone = "danger" | "warn"

type CardProps = {
  title?: React.ReactNode
  badge?: React.ReactNode
  text?: React.ReactNode
  icon?: React.ReactNode
  tone?: Tone
  rows?: React.ReactNode
  preview?: React.ReactNode
  foot?: React.ReactNode
  className?: string
  children?: React.ReactNode
}

export function Lead({ children }: { children: React.ReactNode }) {
  return <p className="mb-1 text-sm [&_b]:font-medium">{children}</p>
}

export function Card({ title, badge, text, icon, tone, rows, preview, foot, className, children }: CardProps) {
  const id = useId()
  const top = title || text || children
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={cn(
        "overflow-hidden rounded-[10px] border bg-card text-card-foreground",
        tone === "danger" && "border-destructive/30",
        tone === "warn" && "border-warn/30",
        className
      )}
    >
      {top && (
        <div className={cn("flex gap-3 px-4 py-3.5 sm:px-[18px]", tone === "warn" && "bg-warn/[0.04]")}>
          {icon && (
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-full bg-muted [&_svg]:size-4",
                tone === "warn" && "bg-warn/10 text-warn",
                tone === "danger" && "bg-destructive/10 text-destructive"
              )}
            >
              {icon}
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            {(title || text) && (
              <div className="flex flex-col gap-0.5">
                {title && (
                  <h2 id={id} className="flex flex-wrap items-center gap-2 text-[15px] leading-snug font-medium">
                    {title}
                    {badge}
                  </h2>
                )}
                {text && <p className="text-[13px] text-muted-foreground">{text}</p>}
              </div>
            )}
            {children}
          </div>
        </div>
      )}
      {rows}
      {preview}
      {foot && <CardFoot tone={tone}>{foot}</CardFoot>}
    </section>
  )
}

export function CardFoot({ tone, children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 border-t bg-band px-4 py-1.5 text-[13px] text-muted-foreground sm:px-[18px] [&>p]:min-w-0 [&>p]:flex-1",
        tone === "danger" && "border-destructive/20 bg-destructive/5 text-destructive",
        tone === "warn" && "border-warn/20 bg-warn/5"
      )}
    >
      {children}
    </div>
  )
}

export function CardPreview({
  label,
  icon,
  children,
}: {
  label: React.ReactNode
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 border-t bg-band px-4 py-3 sm:px-[18px]">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </p>
      <div className="min-w-0 overflow-x-auto rounded-lg border bg-background p-3 text-sm">{children}</div>
    </div>
  )
}

export function CardRow({
  icon,
  title,
  text,
  end,
  to,
  className,
  children,
}: {
  icon?: React.ReactNode
  title?: React.ReactNode
  text?: React.ReactNode
  end?: React.ReactNode
  to?: string
  className?: string
  children?: React.ReactNode
}) {
  const body = (
    <>
      {icon}
      <div className="flex min-w-0 flex-1 flex-col">
        {title && (
          <span className="truncate text-sm" dir="auto">
            {title}
          </span>
        )}
        {text && <span className="text-[13px] text-muted-foreground">{text}</span>}
        {children}
      </div>
      {end && <div className="flex shrink-0 items-center gap-2 text-[13px]">{end}</div>}
      {to && <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
    </>
  )
  const style = cn(
    "flex min-h-12 items-center gap-3 border-t px-4 py-2 first:border-t-0 sm:min-h-11 sm:px-[18px] [section>&:first-child]:border-t-0",
    to && "outline-none hover:bg-muted/60 focus-visible:bg-muted",
    className
  )
  return to ? (
    <Link to={to} className={style}>
      {body}
    </Link>
  ) : (
    <div className={style}>{body}</div>
  )
}

export function CardRows({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <div role={label ? "list" : undefined} aria-label={label} className="border-t [&>*:first-child]:border-t-0">
      {children}
    </div>
  )
}

export function SaveCard({
  changed,
  ready = true,
  saving,
  error,
  note,
  submit,
  onSave,
  onCancel,
  extra,
  ...card
}: CardProps & {
  changed: boolean
  ready?: boolean
  saving: boolean
  error?: unknown
  note?: React.ReactNode
  submit?: React.ReactNode
  onSave: () => void
  onCancel?: () => void
  extra?: React.ReactNode
}) {
  const errorText = useErrorText()
  const [was, setWas] = useState(saving)
  const [done, setDone] = useState(false)
  if (was !== saving) {
    setWas(saving)
    if (!saving && !error) setDone(true)
  }
  if (done && changed) setDone(false)
  useUnsaved(changed)
  const status = error ? (
    <p role="alert" className="text-destructive">
      {typeof error === "string" ? error : errorText(error)}
    </p>
  ) : changed ? (
    <p className="font-medium text-primary">
      <Trans>Unsaved changes.</Trans>
    </p>
  ) : done ? (
    <p role="status" className="font-medium text-good">
      <Trans>Saved.</Trans>
    </p>
  ) : (
    <p>{note}</p>
  )
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (changed && ready && !saving) onSave()
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && onCancel) {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <Card
        {...card}
        foot={
          <>
            {extra}
            {status}
            {onCancel && (
              <Button type="button" variant="outline" size="sm" onClick={onCancel}>
                <Trans>Cancel</Trans>
              </Button>
            )}
            <Button
              type="submit"
              size="sm"
              variant={changed && ready ? "default" : "outline"}
              disabled={!changed || !ready || saving}
              className={cn(!(changed && ready) && "disabled:opacity-100 disabled:text-muted-foreground")}
            >
              {saving && <Spinner data-icon="inline-start" />}
              {submit ?? <Trans>Save</Trans>}
            </Button>
          </>
        }
      />
    </form>
  )
}

export function DangerCard({
  title,
  text,
  note,
  action,
}: {
  title: React.ReactNode
  text: React.ReactNode
  note?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <Card
      tone="danger"
      title={title}
      text={text}
      foot={
        <>
          <p>{note}</p>
          {action}
        </>
      }
    />
  )
}

export function Dot({
  tone,
  children,
}: {
  tone: "good" | "warn" | "late" | "muted" | "info"
  children: React.ReactNode
}) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border bg-background px-2 text-xs leading-5 font-medium whitespace-nowrap">
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          tone === "good" && "bg-good",
          tone === "warn" && "bg-warn",
          tone === "late" && "bg-late",
          tone === "muted" && "bg-muted-foreground/60",
          tone === "info" && "bg-chart-1"
        )}
      />
      {children}
    </span>
  )
}
