import { Trans } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { useUnsaved } from "@/lib/unsaved"
import { cn } from "@/lib/utils"

export function CardStack({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex w-full min-w-0 flex-col gap-3", className)}>{children}</div>
}

export function CardIntro({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] leading-relaxed text-foreground">{children}</p>
}

export function SettingsCard({
  id,
  title,
  text,
  danger,
  className,
  children,
}: {
  id?: string
  title?: React.ReactNode
  text?: React.ReactNode
  danger?: boolean
  className?: string
  children?: React.ReactNode
}) {
  return (
    <section
      id={id}
      className={cn(
        "flex min-w-0 scroll-mt-16 flex-col overflow-hidden rounded-[10px] border bg-card",
        danger && "border-destructive/30",
        className
      )}
    >
      {title && (
        <CardBody>
          <CardHeading title={title} text={text} />
        </CardBody>
      )}
      {children}
    </section>
  )
}

export function CardHeading({ title, text }: { title: React.ReactNode; text?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h2 className="text-[15px] leading-snug font-medium">{title}</h2>
      {text && <p className="text-[13px] leading-normal text-muted-foreground">{text}</p>}
    </div>
  )
}

export function CardBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex min-w-0 flex-col gap-3 px-4 py-3.5 sm:px-[18px]", className)}>{children}</div>
}

export function CardRow({
  className,
  children,
  editing,
}: {
  className?: string
  children: React.ReactNode
  editing?: boolean
}) {
  return (
    <div
      className={cn(
        "flex min-h-12 min-w-0 items-center gap-3 border-t px-4 py-2 text-sm sm:px-[18px]",
        editing && "flex-col items-stretch gap-3 bg-muted/40 py-3",
        className
      )}
    >
      {children}
    </div>
  )
}

export function CardHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground sm:px-[18px]">
      {children}
    </div>
  )
}

export function CardFoot({
  note,
  danger,
  children,
}: {
  note?: React.ReactNode
  danger?: boolean
  children?: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 border-t bg-muted/40 px-4 py-1.5 text-[13px] text-muted-foreground sm:px-[18px]",
        danger && "border-destructive/30 bg-destructive/5"
      )}
    >
      <div className="min-w-0 flex-1 basis-48">{note}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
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
    <div className="flex min-w-0 flex-col gap-2.5 border-t bg-muted/60 px-4 pt-3.5 pb-4 sm:px-[18px]">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </p>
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

export function SaveButtons({
  changed,
  ready = true,
  saving,
  onCancel,
  submit,
}: {
  changed: boolean
  ready?: boolean
  saving: boolean
  onCancel?: () => void
  submit?: React.ReactNode
}) {
  return (
    <>
      {changed && onCancel && (
        <Button type="button" variant="outline" size="sm" className="max-sm:h-10" onClick={onCancel}>
          <Trans>Cancel</Trans>
        </Button>
      )}
      <Button
        type="submit"
        size="sm"
        className="max-sm:h-10"
        variant={changed ? "default" : "outline"}
        disabled={!changed || !ready || saving}
      >
        {saving && <Spinner data-icon="inline-start" />}
        {submit ?? <Trans>Save</Trans>}
      </Button>
    </>
  )
}

export function SaveCard({
  id,
  title,
  text,
  note,
  changed,
  ready = true,
  saving,
  error,
  onSave,
  onCancel,
  preview,
  after,
  submit,
  children,
}: {
  id?: string
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  submit?: React.ReactNode
  changed: boolean
  ready?: boolean
  saving: boolean
  error?: unknown
  onSave: () => void
  onCancel?: () => void
  preview?: React.ReactNode
  after?: React.ReactNode
  children?: React.ReactNode
}) {
  useUnsaved(changed)
  return (
    <SettingsCard id={id}>
      <form
        className="flex min-w-0 flex-col"
        onSubmit={(e) => {
          e.preventDefault()
          if (changed && ready) onSave()
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && changed && onCancel) {
            e.stopPropagation()
            onCancel()
          }
        }}
      >
        <CardBody>
          <CardHeading title={title} text={text} />
          {children && <FieldGroup className="gap-4">{children}</FieldGroup>}
          <ErrorAlert error={error} />
        </CardBody>
        {after}
        {preview}
        <CardFoot
          note={
            changed ? (
              <span className="font-medium text-primary">
                <Trans>Unsaved change.</Trans>
              </span>
            ) : (
              note
            )
          }
        >
          <SaveButtons changed={changed} ready={ready} saving={saving} onCancel={onCancel} submit={submit} />
        </CardFoot>
      </form>
    </SettingsCard>
  )
}
