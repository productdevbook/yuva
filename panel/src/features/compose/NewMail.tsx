import { Trans } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { MailForm } from "@/features/compose/MailForm"
import { NewConversation } from "@/features/compose/NewConversation"
import type { InboxAddress } from "@/features/inbox/address"
import { useDrafts } from "@/features/inbox/queries"
import type { DraftItem } from "@/lib/api"
import { useChannelMap } from "@/lib/workspace"

function StoredMail({ id, onClose }: { id: string; onClose: () => void }) {
  const drafts = useDrafts({ mine: true, scheduled: false })
  const [draft, setDraft] = useState<DraftItem>()
  const found = drafts.data?.pages.flatMap((p) => p.items).find((x) => x.draft.id === id)
  if (!draft && found) setDraft(found)
  if (draft) return <MailForm draft={draft} onClose={onClose} />
  if (drafts.isFetching) return null
  return (
    <EmptyPage
      icon={<MailIcon />}
      title={<Trans>This draft is gone</Trans>}
      text={<Trans>It was sent or discarded.</Trans>}
      action={
        <Button variant="outline" onClick={onClose}>
          <Trans>Back to the list</Trans>
        </Button>
      }
    />
  )
}

export function NewMail({ address, onClose }: { address: InboxAddress; onClose: () => void }) {
  const { params, scope, href } = address
  const channels = [...useChannelMap().values()]
  const draftId = params.get("draft")
  const contactId = params.get("contact") ?? undefined
  const mails = channels.some((c) => c.kind === "email")
  if (draftId) return <StoredMail id={draftId} onClose={onClose} />
  if (params.get("new") === "conversation" || (channels.length > 0 && !mails))
    return <NewConversation contactId={contactId} onClose={onClose} />
  return (
    <>
      <MailForm boxes={scope?.inboxes.map((i) => i.id)} onClose={onClose} />
      {channels.some((c) => c.kind !== "email") && (
        <div className="flex shrink-0 justify-center p-3">
          <LinkButton variant="ghost" size="sm" to={href({ new: "conversation" })}>
            <Trans>Write in a chat or app instead</Trans>
          </LinkButton>
        </div>
      )}
    </>
  )
}
