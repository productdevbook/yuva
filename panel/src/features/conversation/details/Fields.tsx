import { Trans } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useId, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { useUpdateConversation } from "@/features/conversation/queries"
import { FieldInput } from "@/features/fields/FieldInput"
import { byPosition, isSet, type FieldValue } from "@/features/fields/value"
import { ApiError } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { offeredIn } from "@/lib/offered"
import { useCustomFields } from "@/lib/workspace"

export function Fields() {
  const errorText = useErrorText()
  const { c } = useCurrent()
  const uid = useId()
  const fields = (useCustomFields("conversation").data ?? [])
    .filter((f) => offeredIn(f, c.inbox_id))
    .toSorted(byPosition)
  const update = useUpdateConversation(c.id)
  const [filling, setFilling] = useState<string[]>([])
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null)
  if (fields.length === 0) return null
  const save = (key: string, value: FieldValue | null) => {
    setFailure(null)
    update.mutate(
      { fields: { [key]: value } },
      {
        onError: (error) =>
          setFailure({
            key: (error instanceof ApiError && error.code === "field_invalid" && error.field) || key,
            error,
          }),
      }
    )
  }
  const shown = fields.filter((f) => f.type === "checkbox" || isSet(c.fields?.[f.key]) || filling.includes(f.key))
  const empty = fields.filter((f) => !shown.includes(f))
  const stray = failure && !shown.some((f) => f.key === failure.key) ? failure.error : undefined
  return (
    <Section title={<Trans>Fields</Trans>} part="fields">
      {shown.length > 0 && (
        <FieldGroup className="gap-4">
          {shown.map((f) => {
            const id = `${uid}-${f.key}`
            const error = failure?.key === f.key ? failure.error : undefined
            return (
              <Field
                key={f.id}
                orientation={f.type === "checkbox" ? "horizontal" : "vertical"}
                data-invalid={!!error || undefined}
              >
                <FieldLabel htmlFor={id}>{f.name}</FieldLabel>
                <FieldInput
                  field={f}
                  id={id}
                  value={c.fields?.[f.key]}
                  onValue={(v) => save(f.key, v)}
                  invalid={!!error}
                />
                {!!error && <FieldError>{errorText(error)}</FieldError>}
              </Field>
            )
          })}
        </FieldGroup>
      )}
      <ErrorAlert error={stray} />
      {empty.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {empty.map((f) => (
            <Button
              key={f.id}
              variant="outline"
              size="xs"
              onClick={() => {
                setFilling((k) => [...k, f.key])
                requestAnimationFrame(() => document.getElementById(`${uid}-${f.key}`)?.focus())
              }}
            >
              <PlusIcon data-icon="inline-start" />
              {f.name}
            </Button>
          ))}
        </div>
      )}
    </Section>
  )
}
