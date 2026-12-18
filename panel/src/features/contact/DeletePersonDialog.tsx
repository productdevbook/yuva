import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Skeleton } from "@/components/ui/skeleton"
import { useContactDeletionPreview, useDeleteContact } from "@/features/contact/queries"
import { toast } from "@/lib/toast"

export function DeletePersonDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const { t } = useLingui()
  const { replace } = useRouter()
  const preview = useContactDeletionPreview(id, true)
  const remove = useDeleteContact(id)
  const p = preview.data
  return (
    <PanelDialog
      title={<Trans>Delete {name}?</Trans>}
      description={<Trans>The person, the notes about them and everything they wrote are deleted for good.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          remove.mutate(undefined, {
            onSuccess: () => {
              toast(t`${name} deleted`)
              void replace("/contacts", { block: false })
            },
          })
        }}
      >
        {p ? (
          <p>
            {(p.conversation_count > 0 || !p.has_hidden_conversations) && (
              <Plural
                value={p.conversation_count}
                _0="There are no conversations with them."
                one="# conversation is deleted too."
                other="# conversations are deleted too."
              />
            )}{" "}
            {p.has_hidden_conversations && <Trans>Conversations in mailboxes you cannot read are deleted too.</Trans>}
          </p>
        ) : (
          preview.isPending && <Skeleton className="h-5 w-56" />
        )}
        <ErrorAlert error={preview.error ?? remove.error} />
        <SubmitRow destructive submit={<Trans>Delete</Trans>} busy={remove.isPending} ready={!!p} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
