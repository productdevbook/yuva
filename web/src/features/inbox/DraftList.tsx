import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useMemo, useRef } from "react"
import { Link, useNavigate } from "react-router"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { useAuthorLabel } from "@/features/inbox/authors"
import type { ListProps } from "@/features/inbox/ConversationList"
import { InboxRow } from "@/components/common/InboxRow"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MentionList"
import { useDrafts } from "@/features/inbox/queries"
import { useWorkspaceSettings } from "@/features/settings/connected-apps/queries"
import type { DraftAuthorKind, DraftItem } from "@/lib/api"

const AUTHORS: readonly string[] = ["bot", "assistant", "member"]

function SuggestedHead({ author, onAuthor }: { author: string; onAuthor: (author: string) => void }) {
  const { t } = useLingui()
  const workspace = useWorkspaceSettings().data
  return (
    <div className="flex flex-col gap-2 px-4 pt-1 pb-2 text-caption text-faint">
      <NativeSelect
        size="sm"
        value={author}
        onChange={(e) => onAuthor(e.target.value)}
        aria-label={t`Drafts waiting`}
        data-testid="draft-author"
      >
        <NativeSelectOption value="">{t`Drafts waiting`}</NativeSelectOption>
        <NativeSelectOption value="bot">{t`Bots`}</NativeSelectOption>
        <NativeSelectOption value="assistant">{t`Assistants`}</NativeSelectOption>
        <NativeSelectOption value="member">{t`Members`}</NativeSelectOption>
      </NativeSelect>
      {workspace && (
        <p className="m-0" data-testid="drafts-note">
          {workspace.bots_may_send ? (
            <Trans>
              Assistants and API keys may send replies themselves: <b>Bots may send</b> is on in this workspace.
            </Trans>
          ) : (
            <Trans>
              Assistants and API keys write drafts; a member reviews and sends them. <b>Bots may send</b> is off in this
              workspace.
            </Trans>
          )}{" "}
          <Link
            to="/settings/api-keys"
            className="text-fg2 underline underline-offset-4"
            data-testid="drafts-note-link"
          >
            <Trans>Change in API & MCP</Trans>
          </Link>
        </p>
      )}
    </div>
  )
}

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
  const linkOf = (x: DraftItem) => {
    const compose = mine && x.composed
    const to = href({}, compose ? null : x.conversation.id)
    const extra = compose
      ? `new=mail&draft=${x.draft.id}`
      : mine
        ? x.draft.send_error && `draft=${x.draft.id}`
        : `m=${x.draft.id}`
    return extra ? `${to}${to.includes("?") ? "&" : "?"}${extra}` : to
  }
  const currentDraft =
    params.get("draft") ?? params.get("m") ?? items.find((x) => x.conversation.id === id)?.draft.id ?? null
  const { cursorId } = useListCursor(
    rows,
    id ? currentDraft : null,
    (draftId) => {
      const x = items.find((i) => i.draft.id === draftId)
      if (x) navigate(linkOf(x))
    },
    true,
    scroller,
    !id,
    !id
  )
  const ids = useMemo(() => [...new Set(items.map((x) => x.conversation.id))], [items])
  useEffect(() => onRows(ids), [onRows, ids])
  return (
    <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="draft-list">
      {!mine && <SuggestedHead author={author ?? ""} onAuthor={(v) => navigate(href({ author: v || undefined }))} />}
      <ErrorLine error={list.error} className="px-4 py-2" />
      {list.isPending && <ListSkeleton />}
      {list.data && items.length === 0 && !list.hasNextPage && (
        <EmptyView
          className="flex-1"
          testId="drafts-empty"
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
      <ul className="m-0 flex list-none flex-col gap-px px-0 py-1" aria-label={t`Drafts`}>
        {items.map((x) => {
          const d = x.draft
          const who = x.conversation.contact.name || x.conversation.contact.email || t`Unknown sender`
          const by = label(d.author)
          return (
            <InboxRow
              key={d.id}
              id={d.id}
              inboxId={x.conversation.inbox_id}
              sender={mine ? t`To: ${who}` : who}
              subject={mine ? x.conversation.subject.trim() : by}
              snippet={
                d.send_error ? (
                  <span className="text-destructive">{d.send_error.detail}</span>
                ) : d.kind === "forward" ? (
                  [d.forward?.to.join(", "), d.body].filter(Boolean).join(" · ")
                ) : (
                  d.body
                )
              }
              at={d.created_at}
              current={d.id === currentDraft}
              cursor={d.id === cursorId}
              to={linkOf(x)}
              testId="draft-row"
            />
          )
        })}
      </ul>
      <MoreButton query={list} />
    </div>
  )
}
