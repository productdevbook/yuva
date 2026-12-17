import { Trans, useLingui } from "@lingui/react/macro"
import { AtSignIcon } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import { useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { useAuthorLabel } from "@/features/inbox/authors"
import type { ListProps } from "@/features/inbox/ConversationList"
import { ListHead } from "@/features/inbox/ListHead"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useMarkAllMentionsSeen, useMarkMentionSeen, useMentions } from "@/features/inbox/queries"
import { Dot, Row, RowProduct, RowTime } from "@/features/inbox/Row"

export function MentionList({ address, views, onRows, start }: ListProps) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { id, scope, href, params } = address
  const scroller = useRef<HTMLDivElement>(null)
  const mentions = useMentions()
  const markOne = useMarkMentionSeen()
  const markAll = useMarkAllMentionsSeen()
  const label = useAuthorLabel()
  const unreadOnly = params.get("seen") === "unread"
  const items = useMemo(
    () =>
      (mentions.data?.pages.flatMap((p) => p.items) ?? []).filter(
        (m) => (!scope || scope.inboxes.some((i) => i.id === m.conversation.inbox_id)) && (!unreadOnly || !m.seen)
      ),
    [mentions.data, scope, unreadOnly]
  )
  const rows = useMemo(() => items.map((m) => ({ id: m.note.id })), [items])
  const linkOf = (m: (typeof items)[number]) => href({ m: m.note.id }, m.conversation.id)
  const seen = (noteId: string) => {
    if (!items.find((m) => m.note.id === noteId)?.seen) markOne.mutate(noteId)
  }
  const open = (noteId: string) => {
    const m = items.find((x) => x.note.id === noteId)
    if (!m) return
    seen(noteId)
    void navigate(linkOf(m))
  }
  const currentNote = params.get("m") ?? items.find((m) => m.conversation.id === id)?.note.id ?? null
  const { cursorId } = useListCursor(rows, id ? currentNote : null, open, true, scroller, !id, !id)
  const ids = useMemo(() => [...new Set(items.map((m) => m.conversation.id))], [items])
  useEffect(() => onRows(ids), [onRows, ids])
  return (
    <>
      <ListHead address={address} views={views} start={start} />
      <div ref={scroller} className="flex flex-col gap-3">
        {items.some((m) => !m.seen) && (
          <Button variant="ghost" className="ms-auto" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
            <Trans>Mark all as read</Trans>
          </Button>
        )}
        <ListError error={mentions.error ?? markAll.error} onRetry={() => void mentions.refetch()} />
        {mentions.isPending && <RowSkeletons />}
        {mentions.data && items.length === 0 && !mentions.hasNextPage && (
          <EmptyPage
            icon={<AtSignIcon />}
            title={<Trans>Nobody has mentioned you yet</Trans>}
            text={<Trans>When a teammate writes @ and your name in a note, the note shows up here.</Trans>}
          />
        )}
        <div
          role="list"
          aria-label={t`Mentions`}
          className="overflow-hidden rounded-lg border bg-background empty:hidden max-md:-mx-4 max-md:rounded-none max-md:border-x-0"
        >
          {items.map((m) => (
            <Row
              key={m.note.id}
              id={m.note.id}
              to={linkOf(m)}
              onOpen={() => seen(m.note.id)}
              label={m.note.text}
              title={m.note.text}
              sub={
                <>
                  <span className="shrink-0 truncate">{label(m.note.author)}</span>
                  <RowProduct inboxId={m.conversation.inbox_id} />
                  <Dot />
                  <span className="truncate">
                    {m.conversation.subject || m.conversation.contact.name || m.conversation.contact.email}
                  </span>
                </>
              }
              end={<RowTime at={m.note.created_at} />}
              unread={!m.seen}
              current={!!id && m.note.id === currentNote}
              cursor={m.note.id === cursorId}
            />
          ))}
        </div>
        <MoreButton query={mentions} />
      </div>
    </>
  )
}
