import { Trans, useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"
import { PlusIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Spinner } from "@/components/ui/spinner"
import { useContact, useTagContacts } from "@/features/contact/queries"
import type { ContactTag } from "@/lib/api"
import { byKeywords } from "@/lib/highlight"
import { useSession } from "@/lib/session"
import { useContactTags } from "@/lib/workspace"

export function TagsDialog({
  title,
  only,
  chosen = [],
  error,
  onPick,
  onClose,
}: {
  title: string
  only?: string[]
  chosen?: string[]
  error?: unknown
  onPick: (tag: ContactTag) => void
  onClose: () => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { navigate } = useRouter()
  const tags = useContactTags()
  const shown = tags.data?.filter((x) => !only || only.includes(x.id)) ?? []
  const none = tags.data?.length === 0
  return (
    <CommandDialog open onOpenChange={(open) => !open && onClose()} title={title} description={title}>
      <Command filter={byKeywords} loop>
        <CommandInput placeholder={title} />
        <ErrorAlert error={error} />
        {!tags.data && <ErrorAlert error={tags.error} onRetry={() => void tags.refetch()} />}
        <CommandList>
          {tags.isPending && <Spinner className="mx-auto my-4" />}
          {none && (
            <p className="py-6 text-center text-sm">
              <Trans>No tags yet</Trans>
            </p>
          )}
          {shown.length > 0 && (
            <CommandEmpty>
              <Trans>Nothing found</Trans>
            </CommandEmpty>
          )}
          {shown.map((x) => (
            <CommandItem
              key={x.id}
              value={x.id}
              keywords={[x.name]}
              data-checked={chosen.includes(x.id)}
              onSelect={() => onPick(x)}
            >
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: x.color }} />
              <span className="truncate" dir="auto">
                {x.name}
              </span>
            </CommandItem>
          ))}
          {canManage && !only && tags.data && (
            <CommandItem
              value="new"
              keywords={[t`New tag`]}
              onSelect={() => {
                onClose()
                void navigate("/settings/people-tags")
              }}
            >
              <PlusIcon />
              <Trans>New tag</Trans>
            </CommandItem>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

export function PersonTagsDialog({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  const { t } = useLingui()
  const contact = useContact(contactId)
  const change = useTagContacts()
  const chosen = contact.data?.tag_ids ?? []
  const refused = change.data?.failed[0]
  return (
    <TagsDialog
      title={t`People tags`}
      chosen={chosen}
      error={
        refused?.code === "limit_reached"
          ? t`The person already has 20 tags`
          : (refused?.detail ?? change.error ?? contact.error)
      }
      onPick={(tag) => contact.data && change.mutate({ ids: [contactId], tagId: tag.id, on: !chosen.includes(tag.id) })}
      onClose={onClose}
    />
  )
}
