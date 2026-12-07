import { Trans, useLingui } from "@lingui/react/macro"
import { createContext, useContext, useEffect, useRef, useState } from "react"

import { useEditing, useRow } from "@/components/editing"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { AreaField, TextField } from "@/features/settings/inputs"
import { useErrorText } from "@/lib/errors"

type EditState = { submitted: boolean; error?: string; errorField?: string; clear: () => void }

const EditContext = createContext<EditState>({ submitted: false, clear: () => {} })

const FIRST = "input, textarea, [role=radio], [role=checkbox], button[role=combobox]"

export function InlineEdit({
  invalid,
  dirty,
  errorField,
  submit,
  onSave,
  children,
}: {
  invalid?: boolean
  dirty: boolean
  errorField?: string
  submit?: React.ReactNode
  onSave: () => Promise<unknown>
  children: React.ReactNode
}) {
  const { id, close } = useRow()
  const editing = useEditing()
  const errorText = useErrorText()
  const form = useRef<HTMLFormElement>(null)
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const focus = () => form.current?.querySelector<HTMLElement>(FIRST)?.focus()
  useEffect(focus, [])
  useEffect(() => {
    if (editing.focusTick > 0) focus()
  }, [editing.focusTick])
  const { setDirty } = editing
  useEffect(() => {
    setDirty(id, dirty)
    return () => setDirty(id, false)
  }, [dirty, id, setDirty])
  const save = () => {
    if (busy) return
    setSubmitted(true)
    if (invalid) return
    setBusy(true)
    setError(undefined)
    onSave().then(close, (err: unknown) => {
      setError(errorText(err))
      setBusy(false)
    })
  }
  return (
    <form
      ref={form}
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault()
          e.stopPropagation()
          close()
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target instanceof HTMLTextAreaElement) {
          e.preventDefault()
          save()
        }
      }}
    >
      <EditContext value={{ submitted, error, errorField, clear: () => setError(undefined) }}>
        <FieldGroup>{children}</FieldGroup>
      </EditContext>
      {error && !errorField && <FieldError>{error}</FieldError>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {submit ?? <Trans>Save</Trans>}
        </Button>
        <Button type="button" variant="outline" onClick={close}>
          <Trans>Cancel</Trans>
        </Button>
      </div>
    </form>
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

export function EditChoice<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: { value: T; title: React.ReactNode; hint?: React.ReactNode }[]
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup aria-label={label} value={value} onValueChange={(v) => onChange(v as T)}>
      {options.map((o) => (
        <Field key={o.value} orientation="horizontal">
          <RadioGroupItem id={`${id}-${o.value}`} value={o.value} />
          <div className="flex flex-col gap-0.5">
            <FieldLabel htmlFor={`${id}-${o.value}`}>{o.title}</FieldLabel>
            {o.hint && <span className="text-sm text-muted-foreground">{o.hint}</span>}
          </div>
        </Field>
      ))}
    </RadioGroup>
  )
}

export function EditPick({
  id,
  label,
  value,
  options,
  empty,
  onChange,
}: {
  id: string
  label: React.ReactNode
  value: string[]
  options: (readonly [value: string, label: string])[]
  empty?: React.ReactNode
  onChange: (value: string[]) => void
}) {
  const { t } = useLingui()
  const [query, setQuery] = useState("")
  const shown = options.filter(([, l]) => l.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <FieldSet>
      <FieldLegend variant="label">{label}</FieldLegend>
      {options.length > 8 && (
        <Input
          aria-label={t`Search`}
          placeholder={t`Search`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      )}
      {options.length === 0 && empty && <p className="text-sm text-muted-foreground">{empty}</p>}
      <div className="flex max-h-60 flex-col gap-2.5 overflow-y-auto p-1">
        {shown.map(([v, l]) => (
          <Field key={v} orientation="horizontal">
            <Checkbox
              id={`${id}-${v}`}
              checked={value.includes(v)}
              onCheckedChange={(on) => onChange(on === true ? [...value, v] : value.filter((x) => x !== v))}
            />
            <FieldLabel htmlFor={`${id}-${v}`}>{l}</FieldLabel>
          </Field>
        ))}
      </div>
    </FieldSet>
  )
}
