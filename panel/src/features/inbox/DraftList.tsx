import { Trans, useLingui } from "@lingui/react/macro"
import { FileTextIcon } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import { useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import type { ListProps } from "@/features/inbox/ConversationList"
import { ListHead } from "@/features/inbox/ListHead"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useDrafts } from "@/features/inbox/queries"
import { Dot, Row, RowProduct, RowTime } from "@/features/inbox/Row"
import type { DraftItem } from "@/lib/api"

export function DraftList({ address, views, onRows, start }: ListProps) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const scroller = useRef<HTMLDivElement>(null)
  const { id, scope, href, params } = address
  const inbox_id = scope?.inboxes.length === 1 ? scope.id : undefined
  const list = useDrafts({ inbox_id, mine: true, scheduled: false })
  const items = useMemo(
    () =>
      (list.data?.pages.flatMap((p) => p.items) ?? []).filter(
        (x) => !scope || scope.inboxes.some((i) => i.id === x.conversation.inbox_id)
      ),
    [list.data, scope]
  )
  const rows = useMemo(() => items.map((x) => ({ id: x.draft.id })), [items])
  const linkOf = (x: DraftItem) =>
    x.composed
      ? href({ new: "mail", draft: x.draft.id })
      : href({ draft: x.draft.send_error && x.draft.id }, x.conversation.id)
  const currentDraft =
    params.get("draft") ?? params.get("m") ?? items.find((x) => x.conversation.id === id)?.draft.id ?? null
  const { cursorId } = useListCursor(
    rows,
    id ? currentDraft : null,
    (draftId) => {
      const x = items.find((i) => i.draft.id === draftId)
      if (x) void navigate(linkOf(x))
    },
    true,
    scroller,
    !id,
    !id
  )
  const ids = useMemo(() => [...new Set(items.map((x) => x.conversation.id))], [items])
  useEffect(() => onRows(ids), [onRows, ids])
  return (
    <>
      <ListHead address={address} views={views} start={start} />
      <div ref={scroller} className="flex flex-col gap-3">
        <ListError error={list.error} onRetry={() => void list.refetch()} />
        {list.isPending && <RowSkeletons />}
        {list.data && items.length === 0 && !list.hasNextPage && (
          <EmptyPage
            icon={<FileTextIcon />}
            title={<Trans>You have no drafts. Mail you start writing is kept here.</Trans>}
          />
        )}
        <div
          role="list"
          aria-label={t`Drafts`}
          className="overflow-hidden rounded-lg border bg-background empty:hidden max-md:-mx-4 max-md:rounded-none max-md:border-x-0"
        >
          {items.map((x) => {
            const d = x.draft
            const who = x.conversation.contact.name || x.conversation.contact.email || t`Unknown sender`
            const subject = x.conversation.subject.trim() || t`(no subject)`
            return (
              <Row
                key={d.id}
                id={d.id}
                to={linkOf(x)}
                label={subject}
                title={subject}
                tags={
                  d.send_error && (
                    <Badge variant="destructive">
                      <Trans>Not sent</Trans>
                    </Badge>
                  )
                }
                sub={
                  <>
                    <span className="shrink-0 truncate">{t`To: ${who}`}</span>
                    <RowProduct inboxId={x.conversation.inbox_id} />
                    <Dot />
                    <span className="truncate">
                      {d.send_error?.detail ??
                        [d.kind === "forward" && d.forward?.to.join(", "), d.body].filter(Boolean).join(" · ")}
                    </span>
                  </>
                }
                end={<RowTime at={d.created_at} />}
                current={d.id === currentDraft}
                cursor={d.id === cursorId}
              />
            )
          })}
        </div>
        <MoreButton query={list} />
      </div>
    </>
  )
}
