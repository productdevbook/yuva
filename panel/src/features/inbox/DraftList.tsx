import { Trans, useLingui } from "@lingui/react/macro"
import { FileTextIcon, SparklesIcon } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"
import { useNavigate } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PickSelect } from "@/components/PickSelect"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import { ItemGroup } from "@/components/ui/item"
import { useAuthorLabel } from "@/features/inbox/authors"
import type { ListProps } from "@/features/inbox/ConversationList"
import { ListHead } from "@/features/inbox/ListHead"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useDrafts } from "@/features/inbox/queries"
import { Row } from "@/features/inbox/Row"
import type { DraftAuthorKind, DraftItem } from "@/lib/api"

const AUTHORS: readonly string[] = ["bot", "assistant", "member"]

export function DraftList({ address, onRows }: ListProps) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const label = useAuthorLabel()
  const scroller = useRef<HTMLDivElement>(null)
  const { id, view, scope, href, params } = address
  const mine = view === "drafts"
  const raw = params.get("author") ?? ""
  const author = AUTHORS.includes(raw) ? (raw as DraftAuthorKind) : undefined
  const inbox_id = scope?.inboxes.length === 1 ? scope.id : undefined
  const list = useDrafts(mine ? { inbox_id, mine: true, scheduled: false } : { inbox_id, author })
  const items = useMemo(
    () =>
      (list.data?.pages.flatMap((p) => p.items) ?? []).filter(
        (x) => !scope || scope.inboxes.some((i) => i.id === x.conversation.inbox_id)
      ),
    [list.data, scope]
  )
  const rows = useMemo(() => items.map((x) => ({ id: x.draft.id })), [items])
  const linkOf = (x: DraftItem) =>
    mine && x.composed
      ? href({ new: "mail", draft: x.draft.id })
      : href(mine ? { draft: x.draft.send_error && x.draft.id } : { m: x.draft.id }, x.conversation.id)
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
      <ListHead address={address} />
      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
        {!mine && (
          <div className="px-1 pb-2">
            <PickSelect
              label={t`Written by`}
              value={author ?? "all"}
              options={[
                ["all", t`Everyone`],
                ["bot", t`Bots`],
                ["assistant", t`Assistants`],
                ["member", t`Members`],
              ]}
              onChange={(v) => void navigate(href({ author: v === "all" ? undefined : v }))}
            />
          </div>
        )}
        <ListError error={list.error} onRetry={() => void list.refetch()} />
        {list.isPending && <RowSkeletons />}
        {list.data && items.length === 0 && !list.hasNextPage && (
          <EmptyPage
            icon={mine ? <FileTextIcon /> : <SparklesIcon />}
            title={
              mine ? (
                <Trans>You have no drafts. Mail you start writing is kept here.</Trans>
              ) : (
                <Trans>No drafts are waiting</Trans>
              )
            }
            text={
              !mine && (
                <Trans>
                  Replies an assistant, a bot or a teammate drafts show up here until someone sends or discards them.
                </Trans>
              )
            }
          />
        )}
        <ItemGroup className="gap-0!" aria-label={t`Drafts`}>
          {items.map((x) => {
            const d = x.draft
            const who = x.conversation.contact.name || x.conversation.contact.email || t`Unknown sender`
            return (
              <Row
                key={d.id}
                id={d.id}
                to={linkOf(x)}
                name={mine ? t`To: ${who}` : who}
                inboxId={x.conversation.inbox_id}
                text={[
                  mine ? x.conversation.subject.trim() : label(d.author),
                  d.send_error?.detail ??
                    [d.kind === "forward" && d.forward?.to.join(", "), d.body].filter(Boolean).join(" · "),
                ]
                  .filter(Boolean)
                  .join(": ")}
                trail={
                  d.send_error && (
                    <Badge variant="destructive">
                      <Trans>Not sent</Trans>
                    </Badge>
                  )
                }
                at={d.created_at}
                current={d.id === currentDraft}
                cursor={d.id === cursorId}
              />
            )
          })}
        </ItemGroup>
        <MoreButton query={list} />
      </div>
    </>
  )
}
