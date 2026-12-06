import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useMemo, useRef } from "react"
import { useNavigate } from "react-router"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { Button } from "@/components/ui/button"
import { useAuthorLabel } from "@/features/inbox/authors"
import type { ListProps } from "@/features/inbox/ConversationList"
import { InboxRow } from "@/components/common/InboxRow"
import { useListCursor } from "@/features/inbox/listCursor"
import { useMarkAllMentionsSeen, useMarkMentionSeen, useMentions } from "@/features/inbox/queries"

export function MoreButton({
  query,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }
}) {
  if (!query.hasNextPage) return null
  return (
    <div className="flex justify-center py-3">
      <Button variant="ghost" size="sm" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
        <Trans>Show more</Trans>
      </Button>
    </div>
  )
}

export function MentionList({ address, onRows }: ListProps) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { id, scope, href, params } = address
  const scroller = useRef<HTMLDivElement>(null)
  const mentions = useMentions()
  const markOne = useMarkMentionSeen()
  const markAll = useMarkAllMentionsSeen()
  const label = useAuthorLabel()
  const seen = params.get("seen") ?? ""
  const items = useMemo(
    () =>
      (mentions.data?.pages.flatMap((p) => p.items) ?? []).filter(
        (m) => (!scope || scope.inboxes.some((i) => i.id === m.conversation.inbox_id)) && (seen !== "unread" || !m.seen)
      ),
    [mentions.data, scope, seen]
  )
  const unseen = items.some((m) => !m.seen)
  const rows = useMemo(() => items.map((m) => ({ id: m.note.id })), [items])
  const open = (noteId: string) => {
    const m = items.find((x) => x.note.id === noteId)
    if (!m) return
    if (!m.seen) markOne.mutate(noteId)
    const to = href({}, m.conversation.id)
    navigate(`${to}${to.includes("?") ? "&" : "?"}m=${noteId}`)
  }
  const currentNote = params.get("m") ?? items.find((m) => m.conversation.id === id)?.note.id ?? null
  const { cursorId } = useListCursor(rows, id ? currentNote : null, open, true, scroller, !id, !id)
  const ids = useMemo(() => [...new Set(items.map((m) => m.conversation.id))], [items])
  useEffect(() => onRows(ids), [onRows, ids])
  return (
    <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="mention-list">
      {unseen && (
        <div className="flex justify-end px-3 pt-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={markAll.isPending}
            onClick={() => markAll.mutate()}
            data-testid="mentions-mark-all"
          >
            <Trans>Mark all as read</Trans>
          </Button>
        </div>
      )}
      <ErrorLine error={mentions.error ?? markAll.error} className="px-4 pt-3" />
      {mentions.isPending && <ListSkeleton />}
      {mentions.data && items.length === 0 && !mentions.hasNextPage && (
        <EmptyView
          className="flex-1"
          title={<Trans>Nobody has mentioned you yet</Trans>}
          text={<Trans>When a teammate writes @ and your name in a note, the note shows up here.</Trans>}
        />
      )}
      <ul className="m-0 flex list-none flex-col gap-px px-0 py-1" aria-label={t`Mentions`}>
        {items.map((m) => (
          <InboxRow
            key={m.note.id}
            id={m.note.id}
            inboxId={m.conversation.inbox_id}
            sender={label(m.note.author)}
            subject={m.conversation.subject || m.conversation.contact.name || m.conversation.contact.email}
            snippet={m.note.text}
            at={m.note.created_at}
            unread={!m.seen}
            current={!!id && m.note.id === currentNote}
            cursor={m.note.id === cursorId}
            onClick={() => open(m.note.id)}
            testId="mention-row"
          />
        ))}
      </ul>
      <MoreButton query={mentions} />
    </div>
  )
}
