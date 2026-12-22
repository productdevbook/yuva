import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { Side } from "@/components/Side"
import { TagChips } from "@/features/contact/TagChips"
import type { Contact } from "@/lib/api"
import { useContactTags } from "@/lib/workspace"

export function PersonTags({ contact, onEdit }: { contact: Contact; onEdit: () => void }) {
  const { t } = useLingui()
  const tags = useContactTags()
  return (
    <Side title={<Trans>People tags</Trans>}>
      {!tags.data && <ErrorAlert error={tags.error} onRetry={() => void tags.refetch()} />}
      <div className="flex flex-wrap items-center gap-1.5">
        {contact.tag_ids.length > 0 ? (
          <TagChips ids={contact.tag_ids} />
        ) : (
          <span className="text-muted-foreground">
            <Trans>None yet</Trans>
          </span>
        )}
        <IconButton label={t`Add or remove tags`} onClick={onEdit}>
          <PlusIcon />
        </IconButton>
      </div>
    </Side>
  )
}
