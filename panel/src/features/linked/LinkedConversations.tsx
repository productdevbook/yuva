import { Trans, useLingui } from "@lingui/react/macro"
import { LinkIcon, PartyPopperIcon, ReplyAllIcon, XIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { ItemGroup } from "@/components/ui/item"
import { ConversationItem } from "@/features/linked/ConversationItem"
import { LinkPicker } from "@/features/linked/LinkPicker"
import { useLinked, useLinkMutations, type LinkSubject } from "@/features/linked/queries"
import { ReplyDialog } from "@/features/linked/ReplyDialog"
import { ReplyOutcome } from "@/features/linked/ReplyOutcome"
import { Notice } from "@/features/public/Notice"
import { usePageActions } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"

const REPLY = "R"

export function LinkedConversations({
  subject,
  inboxId,
  offer,
  onOffered,
}: {
  subject: LinkSubject
  inboxId: string
  offer?: string
  onOffered?: () => void
}) {
  const { t } = useLingui()
  const idea = subject.kind === "idea"
  const list = useLinked(subject)
  const { unlink } = useLinkMutations(subject)
  const [picking, setPicking] = useState(false)
  const [replying, setReplying] = useState(false)
  const [replyId, setReplyId] = useState("")
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const open = items.filter((c) => c.status !== "closed").length
  const canReply = !list.isPending && !hasNextPage && open > 0
  const title = idea ? t`Linked feedback` : t`Linked conversations`
  const linkLabel = idea ? t`Link feedback` : t`Link conversations`
  const replyLabel = t`Reply to everyone`
  usePageActions({
    title,
    actions: [
      { id: "linked-link", label: linkLabel, keys: SHORTCUTS.linkSelected, run: () => setPicking(true) },
      ...(canReply ? [{ id: "linked-reply", label: replyLabel, keys: REPLY, run: () => setReplying(true) }] : []),
    ],
  })
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      {offer && canReply && (
        <Notice
          icon={<PartyPopperIcon />}
          actions={
            <>
              <Button size="sm" onClick={() => setReplying(true)}>
                <Trans>Review the reply</Trans>
              </Button>
              <IconButton label={t`Dismiss`} onClick={onOffered}>
                <XIcon />
              </IconButton>
            </>
          }
        >
          <Trans>A reply to the people who asked is ready. Open conversations: {open}</Trans>
        </Notice>
      )}
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto font-semibold">
          {title}
          {items.length > 0 && (
            <span className="ms-2 font-normal text-muted-foreground tabular-nums">{items.length}</span>
          )}
        </h2>
        {canReply && (
          <Button variant="outline" size="sm" title={`${replyLabel} (${REPLY})`} onClick={() => setReplying(true)}>
            <ReplyAllIcon data-icon="inline-start" />
            {replyLabel}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          title={`${linkLabel} (${SHORTCUTS.linkSelected})`}
          onClick={() => setPicking(true)}
        >
          <LinkIcon data-icon="inline-start" />
          {linkLabel}
        </Button>
      </header>
      <ErrorAlert error={list.error ?? unlink.error} />
      {list.isPending ? (
        <RowSkeletons count={2} />
      ) : (
        items.length > 0 && (
          <ItemGroup className="gap-0!">
            {items.map((c) => (
              <ConversationItem key={c.id} c={c} to={`/inbox/${c.id}`}>
                {(name) => (
                  <IconButton label={t`Unlink ${name}`} disabled={unlink.isPending} onClick={() => unlink.mutate(c.id)}>
                    <XIcon />
                  </IconButton>
                )}
              </ConversationItem>
            ))}
          </ItemGroup>
        )
      )}
      {replyId && (
        <ReplyOutcome
          subject={subject}
          replyId={replyId}
          changedAt={list.dataUpdatedAt}
          onDismiss={() => setReplyId("")}
        />
      )}
      {picking && (
        <LinkPicker
          subject={subject}
          inboxId={inboxId}
          linked={new Set(items.map((c) => c.id))}
          onClose={() => setPicking(false)}
        />
      )}
      {replying && (
        <ReplyDialog
          subject={subject}
          open={open}
          initialBody={offer ?? ""}
          onClose={() => setReplying(false)}
          onSent={(id) => {
            setReplying(false)
            setReplyId(id)
            onOffered?.()
          }}
        />
      )}
    </section>
  )
}
