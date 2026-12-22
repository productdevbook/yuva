import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useUpdateContact } from "@/features/contact/queries"
import { ApiError, type Contact } from "@/lib/api"
import { useErrorText } from "@/lib/errors"

export function EditPersonDialog({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const update = useUpdateContact(contact.id)
  const [name, setName] = useState(contact.name)
  const [adding, setAdding] = useState("")
  const [removed, setRemoved] = useState<string[]>([])
  const kept = contact.emails.filter((e) => !removed.includes(e))
  const added = adding.trim()
  const renamed = name.trim() !== contact.name
  const readdressed = !!added || kept.length < contact.emails.length
  const { error, variables } = update
  const refused = !!variables?.emails && error instanceof ApiError ? error.code : undefined
  const addressError =
    refused === "email_taken"
      ? errorText(error)
      : refused === "forbidden"
        ? t`This person also writes to an inbox you cannot access. Ask an admin to change their e-mail addresses.`
        : undefined
  return (
    <PanelDialog title={<Trans>Edit person</Trans>} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          update.mutate(
            {
              ...(renamed ? { name: name.trim() } : {}),
              ...(readdressed ? { emails: added ? [...kept, added] : kept } : {}),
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
          {kept.length > 0 && (
            <ul aria-label={t`E-mail`} className="flex flex-col gap-1 text-sm">
              {kept.map((email) => (
                <li key={email} className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate" title={email}>
                    {email}
                  </span>
                  <IconButton
                    type="button"
                    label={t`Remove ${email}`}
                    disabled={update.isPending}
                    onClick={() => {
                      setRemoved((r) => [...r, email])
                      document.getElementById("edit-email")?.focus()
                    }}
                  >
                    <XIcon />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          {addressError && <FieldError>{addressError}</FieldError>}
          <Field>
            <FieldLabel htmlFor="edit-email">
              <Trans>Add an e-mail address</Trans>
            </FieldLabel>
            <Input id="edit-email" type="email" value={adding} onChange={(e) => setAdding(e.target.value)} />
          </Field>
        </FieldGroup>
        {!addressError && <ErrorAlert error={error} />}
        <SubmitRow
          submit={<Trans>Save</Trans>}
          busy={update.isPending}
          ready={renamed || readdressed}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
