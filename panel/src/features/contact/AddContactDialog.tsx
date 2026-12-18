import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useCreateContact } from "@/features/contact/queries"
import { toast } from "@/lib/toast"

export function AddContactDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const create = useCreateContact()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  return (
    <PanelDialog
      title={<Trans>Add a person</Trans>}
      description={<Trans>Someone who has not written yet. You can start a conversation with them next.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(
            { name: name.trim() || undefined, emails: email.trim() ? [email.trim()] : undefined },
            {
              onSuccess: (c) => {
                void navigate(`/contacts/${c.id}`)
                toast(t`Person added`)
              },
            }
          )
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="person-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input id="person-name" autoFocus maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="person-email">
              <Trans>E-mail</Trans>
            </FieldLabel>
            <Input id="person-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </FieldGroup>
        <ErrorAlert error={create.error} />
        <SubmitRow
          submit={<Trans>Add person</Trans>}
          busy={create.isPending}
          ready={!!name.trim() || !!email.trim()}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
