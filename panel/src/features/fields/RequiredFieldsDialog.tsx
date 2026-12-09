import { Trans } from "@lingui/react/macro"
import { useEffect, useId, useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { useConversation, useUpdateConversation } from "@/features/conversation/queries"
import { FieldInput } from "@/features/fields/FieldInput"
import { byPosition, isSet, type FieldValue } from "@/features/fields/value"
import { ApiError } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { offeredIn } from "@/lib/offered"
import { useCustomFields } from "@/lib/workspace"

export type RequiredRequest = { conversationId: string; field?: string; resolve: (done: boolean) => void }

export function RequiredFieldsDialog({
  request,
  onDone,
}: {
  request: RequiredRequest
  onDone: (done: boolean) => void
}) {
  const errorText = useErrorText()
  const uid = useId()
  const conversation = useConversation(request.conversationId).data
  const definitions = useCustomFields("conversation").data
  const update = useUpdateConversation(request.conversationId)
  const [values, setValues] = useState<Record<string, FieldValue | null>>({})
  const settled = useRef(false)
  const missing =
    conversation && definitions
      ? definitions
          .toSorted(byPosition)
          .filter(
            (f) =>
              (f.required_on_close && offeredIn(f, conversation.inbox_id) && !isSet(conversation.fields?.[f.key])) ||
              f.key === request.field
          )
      : undefined
  const nothing = missing?.length === 0
  useEffect(() => {
    if (!nothing || settled.current) return
    settled.current = true
    onDone(true)
  })
  if (!missing || nothing) return null
  const valueOf = (key: string, type: string) => values[key] ?? (type === "checkbox" ? false : null)
  const error = update.error
  const wrong = error instanceof ApiError && error.code === "field_invalid" ? error.field : undefined
  return (
    <PanelDialog
      title={<Trans>Fill in before closing</Trans>}
      description={<Trans>This inbox asks for these fields before a conversation is closed.</Trans>}
      onClose={() => onDone(false)}
    >
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = Object.fromEntries(missing.map((f) => [f.key, valueOf(f.key, f.type)]))
          update.mutate({ fields }, { onSuccess: () => onDone(true) })
        }}
      >
        <FieldGroup>
          {missing.map((f) => {
            const id = `${uid}-${f.key}`
            return (
              <Field key={f.id} data-invalid={wrong === f.key || undefined}>
                <FieldLabel htmlFor={id}>{f.name}</FieldLabel>
                <FieldInput
                  field={f}
                  id={id}
                  immediate
                  value={valueOf(f.key, f.type)}
                  onValue={(v) => setValues((x) => ({ ...x, [f.key]: v }))}
                  invalid={wrong === f.key}
                />
                {wrong === f.key && <FieldError>{errorText(error)}</FieldError>}
              </Field>
            )
          })}
        </FieldGroup>
        {!wrong && <ErrorAlert error={error} />}
        <SubmitRow
          submit={<Trans>Save and close</Trans>}
          ready={missing.every((f) => isSet(valueOf(f.key, f.type)))}
          busy={update.isPending}
          onCancel={() => onDone(false)}
        />
      </form>
    </PanelDialog>
  )
}
