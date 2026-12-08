import { Trans } from "@lingui/react/macro"
import { CircleAlertIcon, CircleCheckIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"
import { useUnsaved } from "@/lib/unsaved"
import { cn } from "@/lib/utils"
import { CardBody, CardFoot, CardHeading, SettingsCard } from "@/components/SettingsCard"

type Tone = "warn" | "bad" | "good"
export function AttentionCard({
  tone = "warn",
  title,
  text,
  note,
  action,
}: {
  tone?: Tone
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
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-[15px] leading-snug font-medium">{title}</h2>
          {text && <div className="text-[13px] leading-normal text-muted-foreground">{text}</div>}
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
  action: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <SettingsCard danger>
      <CardBody>
        <CardHeading title={title} text={text} />
        {children}
      </CardBody>
      <CardFoot danger note={note ?? <Trans>This cannot be undone.</Trans>}>
        {action}
      </CardFoot>
    </SettingsCard>
  )
}

export function EditorRow({
  label,
  note,
  changed,
  ready = true,
  saving,
  error,
  onSave,
  onCancel,
  remove,
  submit,
  preview,
  children,
}: {
  label?: React.ReactNode
  note?: React.ReactNode
  changed: boolean
  ready?: boolean
  saving: boolean
  error?: unknown
  onSave: () => void
  onCancel: () => void
  remove?: React.ReactNode
  submit?: React.ReactNode
  preview?: React.ReactNode
  children: React.ReactNode
}) {
  useUnsaved(changed)
  return (
    <form
      className="flex min-w-0 flex-col border-t bg-primary/[0.03]"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onSave()
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.stopPropagation()
        onCancel()
      }}
    >
      <div className="flex min-w-0 flex-col gap-3 px-4 py-3 sm:px-[18px]">
        {label && <div className="flex flex-wrap items-center gap-2 text-sm">{label}</div>}
        <FieldGroup className="gap-4">{children}</FieldGroup>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        <ErrorAlert error={error} />
      </div>
      {preview}
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-[18px]">
        <div className="me-auto">{remove}</div>
        {changed && (
          <span className="text-[13px] font-medium text-primary">
            <Trans>Unsaved change.</Trans>
          </span>
        )}
        <Button type="button" variant="outline" size="sm" className="max-sm:h-10" onClick={onCancel}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" size="sm" className="max-sm:h-10" disabled={!ready || saving}>
          {saving && <Spinner data-icon="inline-start" />}
          {submit ?? <Trans>Save</Trans>}
        </Button>
      </div>
    </form>
  )
}

export function RowButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" variant="ghost" size="sm" className="shrink-0 max-sm:h-10" {...props}>
      {children}
    </Button>
  )
}

export function ConfirmButton({
  title,
  description,
  confirm: verb,
  run,
  danger = true,
  variant,
  children,
}: {
  title: React.ReactNode
  description: React.ReactNode
  confirm: React.ReactNode
  run: () => Promise<unknown>
  danger?: boolean
  variant?: React.ComponentProps<typeof Button>["variant"]
  children: React.ReactNode
}) {
  const errorText = useErrorText()
  const [ask, dialog] = useConfirm()
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={variant ?? (danger ? "destructive" : "outline")}
        className="max-sm:h-10"
        onClick={() =>
          ask({
            title,
            description,
            confirm: verb,
            run: () => run().catch((err: unknown) => toast(errorText(err))),
          })
        }
      >
        {children}
      </Button>
      {dialog}
    </>
  )
}

export function RadioList<T extends string>({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: { value: T; title: React.ReactNode; hint?: React.ReactNode; disabled?: boolean }[]
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      disabled={disabled}
      className="gap-2"
      onValueChange={(v) => onChange(v as T)}
    >
      {options.map((o) => (
        <label
          key={o.value}
          htmlFor={`${id}-${o.value}`}
          className={cn(
            "flex items-start gap-2.5 text-sm max-sm:min-h-10",
            (disabled || o.disabled) && "cursor-not-allowed opacity-60"
          )}
        >
          <RadioGroupItem id={`${id}-${o.value}`} value={o.value} disabled={o.disabled} className="mt-0.5" />
          <span className="min-w-0">
            <span className="font-medium">{o.title}</span>
            {o.hint && <span className="ms-1.5 text-[13px] text-muted-foreground">{o.hint}</span>}
          </span>
        </label>
      ))}
    </RadioGroup>
  )
}

export function CheckRow({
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
    <label
      htmlFor={id}
      className={cn("flex items-start gap-2.5 text-sm max-sm:min-h-10", disabled && "cursor-not-allowed opacity-60")}
    >
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        className="mt-0.5"
        onCheckedChange={(on) => onChange(on === true)}
      />
      <span className="min-w-0">
        <span className="font-medium">{title}</span>
        {hint && <span className="ms-1.5 text-[13px] text-muted-foreground">{hint}</span>}
      </span>
    </label>
  )
}
