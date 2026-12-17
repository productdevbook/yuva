import { Trans } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { listLink, useInboxChannels } from "@/features/broadcasts/listQueries"
import { ListSender, NameFields, RuleFields, type Rules } from "@/features/broadcasts/lists/ListFields"
import { canSend, nameTaken, useCreateList } from "@/features/broadcasts/lists/queries"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useProductInbox } from "@/lib/products"
import { useInboxes } from "@/lib/workspace"

export function NewListDialog({ onClose }: { onClose: () => void }) {
  const { navigate } = useRouter()
  const at = useScoped()
  const inboxes = useInboxes().data ?? []
  const scope = useProductInbox()
  const [picked, setPicked] = useState("")
  const inbox = picked || scope || (inboxes[0]?.id ?? "")
  const [text, setText] = useState({ name: "", description: "" })
  const [rules, setRules] = useState<Rules>({ double_opt_in: true, public: true, welcome: true, commercial: true })
  const ready = useInboxChannels(inbox).data?.find(canSend)
  const [channel, setChannel] = useState<string | null>(null)
  const sender = channel ?? ready?.id ?? ""
  const create = useCreateList()
  const taken = nameTaken(create.error)
  return (
    <PanelDialog
      title={<Trans>New list</Trans>}
      description={
        <Trans>People join it on your forms, by import or through the API. Each keeps a consent record.</Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate(
            {
              inbox_id: inbox,
              name: text.name.trim(),
              description: text.description.trim(),
              ...rules,
              hosted_page: false,
              channel_id: sender || undefined,
            },
            { onSuccess: (l) => void navigate(at(listLink(l.id))) }
          )
        }}
      >
        <FieldGroup className="-m-1 max-h-[65svh] overflow-y-auto p-1">
          <NameFields
            {...text}
            autoFocus
            taken={taken}
            onChange={(p) => {
              create.reset()
              setText({ ...text, ...p })
            }}
          />
          {inboxes.length > 1 && (
            <Field>
              <FieldLabel htmlFor="list-inbox">
                <Trans>Inbox</Trans>
              </FieldLabel>
              <PickSelect
                id="list-inbox"
                value={inbox}
                options={inboxes.map((i) => [i.id, i.name])}
                onChange={(id) => {
                  setPicked(id)
                  setChannel(null)
                }}
              />
              <FieldDescription>
                <Trans>The list sends in this inbox's name, and replies to its mail land there.</Trans>
              </FieldDescription>
            </Field>
          )}
          <ListSender inboxId={inbox} value={sender} onChange={setChannel} />
          <RuleFields values={rules} onChange={(p) => setRules({ ...rules, ...p })} />
        </FieldGroup>
        <ErrorAlert error={taken ? null : create.error} />
        <SubmitRow
          submit={<Trans>Create list</Trans>}
          busy={create.isPending}
          ready={!!text.name.trim() && !!inbox}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
