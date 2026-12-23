import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { RemoveButton, type Removal } from "@/components/RemoveButton"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { cn } from "@/lib/utils"

export function LinkField({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: React.ReactNode
  hint?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}

export function LinkForm({
  title,
  description,
  submit,
  busy,
  ready,
  destructive,
  locked,
  remove,
  error,
  onSubmit,
  onClose,
  finalFocus,
  start,
  className,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  submit: React.ReactNode
  busy: boolean
  ready: boolean
  destructive?: boolean
  locked?: boolean
  remove?: Removal & { id: string }
  error: unknown
  onSubmit: () => void
  onClose: () => void
  finalFocus?: () => HTMLElement | boolean
  start?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <PanelDialog
      title={title}
      description={description}
      onClose={() => !locked && onClose()}
      className={cn("max-h-[90svh] overflow-y-auto", className)}
      finalFocus={finalFocus}
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !busy) onSubmit()
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return
          e.preventDefault()
          e.currentTarget.requestSubmit()
        }}
      >
        <FieldGroup>{children}</FieldGroup>
        <ErrorAlert error={error} />
        <SubmitRow
          submit={submit}
          busy={busy}
          ready={ready}
          destructive={destructive}
          locked={locked}
          start={remove ? <RemoveButton removal={remove} id={remove.id} onDone={onClose} /> : start}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
