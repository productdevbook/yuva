import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { ItemGroup } from "@/components/ui/item"
import { useConversation, useMessages } from "@/features/conversation/queries"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useConversations } from "@/features/inbox/queries"
import { ConversationItem } from "@/features/linked/ConversationItem"
import { DiscussionDialog } from "@/features/linking/DiscussionDialog"
import { useDebounced } from "@/hooks/use-debounced"
import { useProductInbox } from "@/lib/products"

export function FromConversation({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const inboxId = useProductInbox()
  const [picked, setPicked] = useState<string>()
  const [q, setQ] = useState("")
  const text = useDebounced(q.trim(), 250) || undefined
  const list = useConversations({
    inbox_id: inboxId || undefined,
    kind: ["conversation"],
    channel_kind: ["chat"],
    q: text,
  })
  const conversation = useConversation(picked)
  const messages = useMessages(picked)
  if (conversation.data && messages.data)
    return (
      <DiscussionDialog
        c={conversation.data}
        messages={messages.data.pages.toReversed().flatMap((p) => p.items.toReversed())}
        onClose={onClose}
      />
    )
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <PanelDialog
      title={<Trans>Turn into a discussion</Trans>}
      description={
        <Trans>
          Pick the conversation to answer in public. The next reader finds it under your documentation page.
        </Trans>
      }
      onClose={onClose}
    >
      <SearchField label={t`Search conversations`} value={q} onChange={setQ} />
      <ErrorAlert error={list.error ?? conversation.error ?? messages.error} />
      <div className="max-h-[50svh] overflow-y-auto">
        {list.isPending ? (
          <RowSkeletons count={4} />
        ) : items.length === 0 ? (
          <EmptyPage title={<Trans>No conversations to choose from.</Trans>} />
        ) : (
          <ItemGroup className="gap-0!">
            {items.map((c) => (
              <ConversationItem key={c.id} c={c}>
                {(name) => (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t`Choose the conversation with ${name}`}
                    disabled={picked === c.id}
                    onClick={() => setPicked(c.id)}
                  >
                    <Trans>Choose</Trans>
                  </Button>
                )}
              </ConversationItem>
            ))}
            <MoreButton query={list} />
          </ItemGroup>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          <Trans>Cancel</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
