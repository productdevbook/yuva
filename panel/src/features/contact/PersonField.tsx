import { Trans, useLingui } from "@lingui/react/macro"
import { useId, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { useUpdateContact } from "@/features/contact/queries"
import { FieldInput } from "@/features/fields/FieldInput"
import { isSet, useFieldFormat, type FieldValue } from "@/features/fields/value"
import type { Contact, CustomField } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { cn } from "@/lib/utils"

export function PersonField({ contact, field, end }: { contact: Contact; field: CustomField; end?: boolean }) {
  const { t } = useLingui()
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const format = useFieldFormat()
  const errorText = useErrorText()
  const update = useUpdateContact(contact.id)
  const [mode, setMode] = useState<"show" | "edit" | "save">("show")
  const [sent, setSent] = useState<FieldValue | null>(null)
  const name = field.name
  const stored = contact.attributes?.[field.key]
  const value = mode === "save" ? sent : stored
  const typed = field.type !== "select" && field.type !== "checkbox"

  const show = () => {
    const active = document.activeElement
    const here = !active || active === document.body || !!box.current?.contains(active)
    setMode("show")
    if (here) requestAnimationFrame(() => box.current?.querySelector("button")?.focus({ preventScroll: true }))
  }
  const save = (next: FieldValue | null) => {
    setSent(next)
    setMode("save")
    update.mutate({ set_attributes: { [field.key]: next } }, { onSettled: show })
  }
  const leave = () => setMode((m) => (m === "edit" ? "show" : m))

  return (
    <div
      ref={box}
      className={cn("flex min-w-0 flex-col gap-1", end && "items-end")}
      onBlur={(e) => {
        if (typed && !e.currentTarget.contains(e.relatedTarget)) leave()
      }}
      onKeyDown={(e) => {
        if (mode !== "edit" || !e.currentTarget.contains(e.target as Node)) return
        if (e.key === "Escape") {
          e.preventDefault()
          e.stopPropagation()
          show()
        } else if (e.key === "Enter" && !e.nativeEvent.isComposing && (e.target as Element).id === id && typed) leave()
      }}
    >
      {mode === "show" ? (
        <Button
          variant="ghost"
          size="xs"
          className={cn(
            "h-auto min-h-6 max-w-full justify-start text-start text-sm font-normal whitespace-normal wrap-anywhere",
            end ? "-me-2 text-end" : "-ms-2",
            !isSet(stored) && "text-muted-foreground"
          )}
          title={t`Edit ${name}`}
          aria-describedby={update.error ? `${id}-error` : undefined}
          onClick={() => {
            update.reset()
            setMode("edit")
          }}
        >
          {format(field, stored)}
        </Button>
      ) : (
        <div className="flex w-full min-w-0 items-center justify-end gap-1">
          <div className={cn("flex min-w-0 flex-1", end && field.type === "checkbox" && "justify-end")}>
            <FieldInput
              field={field}
              id={id}
              label={name}
              autoFocus
              onLeave
              disabled={mode === "save"}
              value={value}
              onValue={save}
            />
          </div>
          {isSet(value) && (
            <Button
              variant="ghost"
              size="xs"
              disabled={mode === "save"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => save(null)}
            >
              <Trans>Clear</Trans>
            </Button>
          )}
        </div>
      )}
      {update.error && <FieldError id={`${id}-error`}>{errorText(update.error)}</FieldError>}
    </div>
  )
}
