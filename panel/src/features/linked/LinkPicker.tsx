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
import { MoreButton } from "@/features/inbox/MoreButton"
import { useConversations } from "@/features/inbox/queries"
import { ConversationItem } from "@/features/linked/ConversationItem"
import { useLinkMutations, type LinkSubject } from "@/features/linked/queries"
import { useDebounced } from "@/hooks/use-debounced"

export function LinkPicker({
  subject,
  inboxId,
  linked,
  onClose,
}: {
  subject: LinkSubject
  inboxId: string
  linked: Set<string>
  onClose: () => void
}) {
  const { t } = useLingui()
  const [q, setQ] = useState("")
  const idea = subject.kind === "idea"
  const text = useDebounced(q.trim(), 250) || undefined
  const list = useConversations(
    idea
      ? { kind: ["feedback"], inbox_id: inboxId, idea: "none", q: text }
      : { inbox_id: inboxId, status: ["open", "pending"], q: text }
  )
  const { link } = useLinkMutations(subject)
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((c) => !linked.has(c.id))
  return (
    <PanelDialog
      title={idea ? <Trans>Link feedback</Trans> : <Trans>Link conversations</Trans>}
      description={
        idea ? (
          <Trans>Feedback about this product that belongs to no idea yet.</Trans>
        ) : (
          <Trans>Open conversations about this product. Everyone linked can get one reply.</Trans>
        )
      }
      onClose={onClose}
    >
      <SearchField label={t`Search conversations`} value={q} onChange={setQ} />
      <ErrorAlert error={link.error ?? list.error} />
      <div className="max-h-[50svh] overflow-y-auto">
        {list.isPending ? (
          <RowSkeletons count={4} />
        ) : items.length === 0 ? (
          <EmptyPage title={<Trans>Nothing left to link.</Trans>} />
        ) : (
          <ItemGroup className="gap-0!">
            {items.map((c) => (
              <ConversationItem key={c.id} c={c}>
                {(name) => (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t`Link ${name}`}
                    disabled={link.isPending}
                    onClick={() => link.mutate(c.id)}
                  >
                    <Trans context="link a conversation">Link</Trans>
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
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
