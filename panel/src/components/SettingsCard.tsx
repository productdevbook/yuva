import { Trans } from "@lingui/react/macro"
import { ChevronRightIcon, CircleAlertIcon, CircleCheckIcon, SearchIcon } from "lucide-react"
import { useId, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { useErrorText } from "@/lib/errors"
import { useUnsaved } from "@/lib/unsaved"
import { cn } from "@/lib/utils"

type Tone = "danger" | "warn"

export function CardStack({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex w-full min-w-0 flex-col gap-3", className)}>{children}</div>
}

export function CardIntro({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] leading-relaxed text-foreground">{children}</p>
}

export function CardHeading({
  id,
  title,
  badge,
  text,
}: {
  id?: string
  title?: React.ReactNode
  badge?: React.ReactNode
  text?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {title && (
        <h2 id={id} className="flex flex-wrap items-center gap-2 text-[15px] leading-snug font-medium">
          {title}
          {badge}
        </h2>
      )}
      {text && <p className="text-[13px] leading-normal text-muted-foreground">{text}</p>}
    </div>
  )
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex min-w-0 flex-col gap-3 px-4 py-3.5 sm:px-[18px]", className)}>{children}</div>
}

export function Card({
  id,
  title,
  badge,
  text,
  icon,
  tone,
  bare,
  rows,
  preview,
  foot,
  className,
  children,
}: {
  id?: string
  title?: React.ReactNode
  badge?: React.ReactNode
  text?: React.ReactNode
  icon?: React.ReactNode
  tone?: Tone
  bare?: boolean
  rows?: React.ReactNode
  preview?: React.ReactNode
  foot?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  const heading = useId()
  const inside = !bare && children
  const top = title || text || inside
  return (
    <section
      id={id}
      aria-labelledby={title ? heading : undefined}
      className={cn(
        "flex min-w-0 scroll-mt-16 flex-col overflow-hidden rounded-[10px] border bg-card text-card-foreground",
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
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {(title || text) && <CardHeading id={heading} title={title} badge={badge} text={text} />}
            {inside && children}
          </div>
        </div>
      )}
      {rows}
      {bare && children}
      {preview}
      {foot && <CardFoot tone={tone}>{foot}</CardFoot>}
    </section>
  )
}

export function CardFoot({
  note,
  tone,
  children,
}: {
  note?: React.ReactNode
  tone?: Tone
  children?: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 border-t bg-band px-4 py-1.5 text-[13px] text-muted-foreground sm:px-[18px] [&>p]:min-w-0 [&>p]:flex-1",
        tone === "danger" && "border-destructive/20 bg-destructive/5 text-destructive",
        tone === "warn" && "border-warn/20 bg-warn/5"
      )}
    >
      {note && <div className="min-w-0 flex-1 basis-48">{note}</div>}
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
    <div className="flex min-w-0 flex-col gap-2 border-t bg-band px-4 py-3 sm:px-[18px]">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </p>
      {children}
    </div>
  )
}

export function PreviewBox({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 overflow-x-auto rounded-lg border bg-background p-3 text-sm">{children}</div>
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
  const style = cn(
    "flex min-h-12 min-w-0 items-center gap-3 border-t px-4 py-2 text-sm first:border-t-0 sm:min-h-11 sm:px-[18px] [section>&:first-child]:border-t-0",
    to && "outline-none hover:bg-muted/60 focus-visible:bg-muted",
    className
  )
  if (!title && !text && !icon && !end && !to) return <div className={style}>{children}</div>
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

export function CardHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t bg-band px-4 py-1.5 text-xs font-medium text-muted-foreground sm:px-[18px]">
      {children}
    </div>
  )
}

export function CardSearch({
  label,
  value,
  onChange,
  count,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  count?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-2 px-4 text-[13px] text-muted-foreground sm:px-[18px]">
      <SearchIcon aria-hidden className="size-4 shrink-0" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      {count && <span className="shrink-0 tabular-nums">{count}</span>}
    </div>
  )
}

const SEARCH_FROM = 8

export function SearchRows<T>({
  items,
  text,
  label,
  children,
}: {
  items: T[]
  text: (item: T) => string
  label: string
  children: (shown: T[]) => React.ReactNode
}) {
  const [query, setQuery] = useState("")
  const q = query.trim().toLocaleLowerCase()
  const shown = q ? items.filter((i) => text(i).toLocaleLowerCase().includes(q)) : items
  return (
    <>
      {items.length > SEARCH_FROM && (
        <div className="border-t">
          <CardSearch label={label} value={query} onChange={setQuery} count={shown.length} />
        </div>
      )}
      {children(shown)}
      {items.length > 0 && shown.length === 0 && (
        <CardRow className="justify-center text-muted-foreground">
          <Trans>Nothing matches this search.</Trans>
        </CardRow>
      )}
    </>
  )
}

export function SaveButton({
  changed,
  ready = true,
  saving,
  submit,
}: {
  changed: boolean
  ready?: boolean
  saving: boolean
  submit?: React.ReactNode
}) {
  return (
    <Button
      type="submit"
      size="sm"
      variant={changed && ready ? "default" : "outline"}
      disabled={saving}
      className={cn(!(changed && ready) && "text-muted-foreground")}
    >
      {saving && <Spinner data-icon="inline-start" />}
      {submit ?? <Trans>Save</Trans>}
    </Button>
  )
}

export function onSaveKeys(e: React.KeyboardEvent, { save, cancel }: { save: () => void; cancel?: () => void }) {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    e.stopPropagation()
    save()
  } else if (e.key === "Escape" && cancel) {
    e.stopPropagation()
    cancel()
  }
}

export function SaveCard({
  changed,
  suggested = false,
  ready = true,
  saving,
  error,
  note,
  submit,
  onSave,
  onCancel,
  extra,
  after,
  locked,
  children,
  ...card
}: {
  id?: string
  title?: React.ReactNode
  badge?: React.ReactNode
  text?: React.ReactNode
  icon?: React.ReactNode
  tone?: Tone
  rows?: React.ReactNode
  preview?: React.ReactNode
  className?: string
  children?: React.ReactNode
  changed: boolean
  suggested?: boolean
  ready?: boolean
  saving: boolean
  error?: unknown
  note?: React.ReactNode
  submit?: React.ReactNode
  onSave: () => void
  onCancel?: () => void
  extra?: React.ReactNode
  after?: React.ReactNode
  locked?: boolean
}) {
  const errorText = useErrorText()
  const [was, setWas] = useState(saving)
  const [done, setDone] = useState(false)
  const [tried, setTried] = useState(false)
  if (was !== saving) {
    setWas(saving)
    if (!saving && !error) setDone(true)
  }
  if (done && changed) setDone(false)
  if (tried && ready) setTried(false)
  useUnsaved(changed)
  const savable = changed || suggested
  const save = () => {
    if (!savable || saving) return
    if (!ready) return setTried(true)
    onSave()
  }
  const status = error ? (
    <p role="alert" className="text-destructive">
      {typeof error === "string" ? error : errorText(error)}
    </p>
  ) : tried ? (
    <p role="alert" className="font-medium text-destructive">
      <Trans>Check the fields above.</Trans>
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
        save()
      }}
      onKeyDown={(e) => onSaveKeys(e, { save, cancel: changed ? onCancel : undefined })}
    >
      <Card
        {...card}
        rows={
          <>
            {card.rows}
            {after}
          </>
        }
        foot={
          <>
            {extra}
            {status}
            {changed && onCancel && (
              <Button type="button" variant="outline" size="sm" onClick={onCancel}>
                <Trans>Cancel</Trans>
              </Button>
            )}
            <SaveButton changed={savable} ready={ready} saving={saving} submit={submit} />
          </>
        }
      >
        {children && (
          <FieldGroup inert={locked} className={cn("gap-3", locked && "opacity-60")}>
            {children}
          </FieldGroup>
        )}
      </Card>
    </form>
  )
}

type Attention = "warn" | "bad" | "good"

export function AttentionCard({
  tone = "warn",
  title,
  text,
  note,
  action,
}: {
  tone?: Attention
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  action?: React.ReactNode
}) {
  const Icon = tone === "good" ? CircleCheckIcon : CircleAlertIcon
  return (
    <section
      role={tone === "bad" ? "alert" : "status"}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-[10px] border bg-card",
        tone === "warn" && "border-warn/40",
        tone === "bad" && "border-destructive/40",
        tone === "good" && "border-good/40"
      )}
    >
      <div className="flex items-start gap-3 px-4 py-3.5 sm:px-[18px]">
        <span
          aria-hidden
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
            tone === "warn" && "bg-warn/15 text-warn",
            tone === "bad" && "bg-destructive/10 text-destructive",
            tone === "good" && "bg-good/10 text-good"
          )}
        >
          <Icon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <CardHeading title={title} text={text} />
        </div>
      </div>
      {(note || action) && <CardFoot note={note}>{action}</CardFoot>}
    </section>
  )
}

export function DangerCard({
  title,
  text,
  note,
  action,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  action?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Card
      tone="danger"
      title={title}
      text={text}
      foot={
        <>
          <p>{note ?? <Trans>This cannot be undone.</Trans>}</p>
          {action}
        </>
      }
    >
      {children}
    </Card>
  )
}
