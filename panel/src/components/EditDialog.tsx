import { Trans } from "@lingui/react/macro"
import { createContext, useContext, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldError, FieldGroup } from "@/components/ui/field"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { AreaField, TextField } from "@/features/settings/inputs"
import { useIsMobile } from "@/hooks/use-mobile"
import { useErrorText } from "@/lib/errors"

type EditState = { submitted: boolean; error?: string; errorField?: string; clear: () => void }

const EditContext = createContext<EditState>({ submitted: false, clear: () => {} })

export function EditDialog({
  title,
  description,
  invalid,
  errorField,
  onSave,
  onClose,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  invalid?: boolean
  errorField?: string
  onSave: () => Promise<unknown>
  onClose: () => void
  children: React.ReactNode
}) {
  const narrow = useIsMobile()
  const errorText = useErrorText()
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setSubmitted(true)
    if (invalid) return
    setBusy(true)
    setError(undefined)
    onSave().then(onClose, (err: unknown) => {
      setError(errorText(err))
      setBusy(false)
    })
  }
  const form = (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <EditContext value={{ submitted, error, errorField, clear: () => setError(undefined) }}>
        <FieldGroup>{children}</FieldGroup>
      </EditContext>
      {error && !errorField && <FieldError>{error}</FieldError>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          <Trans>Save</Trans>
        </Button>
      </div>
    </form>
  )
  const open = (next: boolean) => !next && onClose()
  if (narrow)
    return (
      <Sheet open onOpenChange={open}>
        <SheetContent side="bottom" className="max-h-[90svh] overflow-y-auto rounded-t-xl p-4">
          <SheetHeader className="p-0">
            <SheetTitle>{title}</SheetTitle>
            {description && <SheetDescription>{description}</SheetDescription>}
          </SheetHeader>
          {form}
        </SheetContent>
      </Sheet>
    )
  return (
    <Dialog open onOpenChange={open}>
      <DialogContent showCloseButton={false} className="gap-5 sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {form}
      </DialogContent>
    </Dialog>
  )
}

function useShown(id: string, problem: React.ReactNode) {
  const edit = useContext(EditContext)
  const [left, setLeft] = useState(false)
  const server = edit.errorField === id ? edit.error : undefined
  return {
    error: server ?? (problem && (left || edit.submitted) ? problem : undefined),
    blur: () => setLeft(true),
    clear: edit.clear,
  }
}

type Shared = {
  id: string
  label: React.ReactNode
  hint?: React.ReactNode
  problem?: React.ReactNode
  optional?: boolean
}

function labelled(label: React.ReactNode, optional?: boolean) {
  return optional ? (
    <>
      {label}{" "}
      <span className="font-normal text-muted-foreground">
        (<Trans>Optional</Trans>)
      </span>
    </>
  ) : (
    label
  )
}

export function EditText({
  id,
  label,
  hint,
  problem,
  optional,
  value,
  onChange,
  ...input
}: Shared & { value: string; onChange: (value: string) => void } & Omit<
    React.ComponentProps<typeof TextField>,
    "id" | "label" | "hint" | "error" | "value" | "onChange"
  >) {
  const shown = useShown(id, problem)
  return (
    <TextField
      {...input}
      id={id}
      label={labelled(label, optional)}
      hint={hint}
      error={shown.error}
      value={value}
      onBlur={shown.blur}
      onChange={(v) => {
        shown.clear()
        onChange(v)
      }}
    />
  )
}

export function EditArea({
  id,
  label,
  hint,
  problem,
  optional,
  value,
  onChange,
  ...area
}: Shared & { value: string; onChange: (value: string) => void } & Omit<
    React.ComponentProps<typeof AreaField>,
    "id" | "label" | "hint" | "error" | "value" | "onChange"
  >) {
  const shown = useShown(id, problem)
  return (
    <AreaField
      {...area}
      id={id}
      label={labelled(label, optional)}
      hint={hint}
      error={shown.error}
      value={value}
      onBlur={shown.blur}
      onChange={(v) => {
        shown.clear()
        onChange(v)
      }}
    />
  )
}
