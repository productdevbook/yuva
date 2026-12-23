import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { ProductMark } from "@/components/ProductMark"
import { SubmitRow } from "@/components/SubmitRow"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { listLink, useInboxChannels } from "@/features/broadcasts/listQueries"
import { canSend, nameTaken, useCreateList } from "@/features/broadcasts/lists/queries"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useProductInbox } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

export function NewListDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const at = useScoped()
  const inboxes = useInboxes().data ?? []
  const scope = useProductInbox()
  const [picked, setPicked] = useState("")
  const inbox = picked || scope || (inboxes[0]?.id ?? "")
  const [name, setName] = useState("")
  const [confirm, setConfirm] = useState(true)
  const sender = useInboxChannels(inbox).data?.find(canSend)?.id
  const create = useCreateList()
  const taken = nameTaken(create.error)
  return (
    <PanelDialog title={<Trans>New list</Trans>} onClose={onClose}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(
            {
              inbox_id: inbox,
              name: name.trim(),
              description: "",
              double_opt_in: confirm,
              public: true,
              welcome: true,
              commercial: true,
              hosted_page: false,
              channel_id: sender,
            },
            { onSuccess: (l) => void navigate(at(listLink(l.id))) }
          )
        }}
      >
        <FieldGroup>
          <Field data-invalid={taken || undefined}>
            <FieldLabel htmlFor="list-name">
              <Trans>Name of the list</Trans>
            </FieldLabel>
            <Input
              id="list-name"
              autoFocus
              maxLength={100}
              value={name}
              placeholder={t`e.g. Developer news`}
              aria-invalid={taken || undefined}
              onChange={(e) => {
                create.reset()
                setName(e.target.value)
              }}
            />
            {taken ? (
              <FieldError>
                <Trans>This inbox already has a list with this name.</Trans>
              </FieldError>
            ) : (
              <FieldDescription>
                <Trans>It shows on the subscription form and the preferences page.</Trans>
              </FieldDescription>
            )}
          </Field>
          {inboxes.length > 1 && (
            <Field>
              <FieldTitle>
                <Trans>Which product is the list for?</Trans>
              </FieldTitle>
              <div role="group" aria-label={t`Which product is the list for?`} className="flex flex-wrap gap-2">
                {inboxes.map((i) => (
                  <Button
                    key={i.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={i.id === inbox}
                    className="aria-pressed:border-brand aria-pressed:bg-brand-tint aria-pressed:text-brand-ink"
                    onClick={() => setPicked(i.id)}
                  >
                    <ProductMark inbox={i} size="xs" />
                    {i.name}
                  </Button>
                ))}
              </div>
            </Field>
          )}
          <Field orientation="horizontal" className="border-t pt-4">
            <FieldContent>
              <FieldLabel htmlFor="list-confirm">
                <Trans>Subscribers confirm their e-mail</Trans>
              </FieldLabel>
              <FieldDescription>
                <Trans>
                  They get no mail until they click the confirmation link. It keeps out sign-ups nobody asked for.
                </Trans>
              </FieldDescription>
            </FieldContent>
            <Switch id="list-confirm" checked={confirm} onCheckedChange={setConfirm} />
          </Field>
        </FieldGroup>
        <ErrorAlert error={taken ? null : create.error} />
        <SubmitRow
          submit={<Trans>Create list</Trans>}
          busy={create.isPending}
          ready={!!name.trim() && !!inbox}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
