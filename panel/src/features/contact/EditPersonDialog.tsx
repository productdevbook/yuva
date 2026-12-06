import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useUpdateContact } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"

export function EditPersonDialog({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  const update = useUpdateContact(contact.id)
  const [name, setName] = useState(contact.name)
  const [email, setEmail] = useState("")
  const added = email.trim()
  const renamed = name.trim() !== contact.name
  return (
    <PanelDialog title={<Trans>Edit person</Trans>} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          update.mutate(
            {
              ...(renamed ? { name: name.trim() } : {}),
              ...(added ? { emails: [...contact.emails, added] } : {}),
            },
            { onSuccess: onClose }
          )
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="edit-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input id="edit-name" autoFocus maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="edit-email">
              <Trans>Add an e-mail address</Trans>
            </FieldLabel>
            <Input id="edit-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            {contact.emails.length > 0 && <FieldDescription>{contact.emails.join(", ")}</FieldDescription>}
          </Field>
        </FieldGroup>
        <ErrorAlert error={update.error} />
        <SubmitRow submit={<Trans>Save</Trans>} busy={update.isPending} ready={renamed || !!added} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
