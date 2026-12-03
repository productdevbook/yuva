import { Trans, useLingui } from "@lingui/react/macro"
import { PaperclipIcon, TriangleAlertIcon } from "lucide-react"
import { useMemo, useRef } from "react"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ContactAvatar } from "@/components/common/Avatar"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ToneChip } from "@/components/common/ToneChip"
import { formatDateTime, formatShort } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { useListCursor } from "@/features/inbox/listCursor"
import { useDrafts } from "@/features/inbox/queries"
import { useMailInboxes } from "@/features/mail/folders"
import type { DraftItem } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

function DraftRow({
  item,
  current,
  cursor,
  showInbox,
  onOpen,
}: {
  item: DraftItem
  current: boolean
  cursor: boolean
  showInbox: boolean
  onOpen: () => void
}) {
  const { t, i18n } = useLingui()
  const inbox = useInboxes().data?.find((i) => i.id === item.conversation.inbox_id)
  const d = item.draft
  const who = item.conversation.contact.name || item.conversation.contact.email || t`Unknown sender`
  const subject = item.conversation.subject.trim() || t`(no subject)`
  const line = d.body.replace(/\s+/g, " ").trim()
  return (
    <ListRow
      variant="queue"
      onClick={onOpen}
      rowId={item.conversation.id}
      current={current}
      cursor={cursor}
      testId="mail-row"
      icon={<ContactAvatar name={who} mark={inbox?.branding.color ?? ""} className="size-6.5" />}
      sender={<span data-testid="mail-sender">{t`To: ${who}`}</span>}
      title={<span data-testid="mail-subject">{subject}</span>}
      secondary={
        d.send_error ? (
          <span className="text-destructive" data-testid="mail-draft-failed">
            <TriangleAlertIcon aria-hidden className="me-1 inline size-3.5 translate-y-0.5" />
            {d.send_error.detail}
          </span>
        ) : (
          <span data-testid="mail-line">
            <span className="font-medium text-destructive">
              <Trans>Draft:</Trans>
            </span>{" "}
            {line}
          </span>
        )
      }
      labels={
        ((showInbox && inbox) || d.attachments.length > 0) && (
          <>
            {showInbox && inbox && <ToneChip tone="raise">{inbox.name}</ToneChip>}
            {d.attachments.length > 0 && (
              <PaperclipIcon className="size-3.5 shrink-0 text-faint" aria-label={t`Has attachments`} />
            )}
          </>
        )
      }
      date={
        <time dateTime={d.created_at} title={formatDateTime(d.created_at, i18n.locale)}>
          {formatShort(d.created_at, i18n.locale)}
        </time>
      }
    />
  )
}

export function MailDrafts({
  box,
  currentId,
  onOpen,
  onCompose,
  active,
}: {
  box: string
  currentId: string | null
  onOpen: (id: string, editDraft?: string) => void
  onCompose: (item: DraftItem) => void
  active: boolean
}) {
  const { t } = useLingui()
  const mailBoxes = useMailInboxes()
  const scroller = useRef<HTMLDivElement>(null)
  const list = useDrafts({ inbox_id: box === "all" ? undefined : box, mine: true, scheduled: false })
  const items = useMemo(() => {
    const ids = new Set(mailBoxes.map((i) => i.id))
    return (list.data?.pages.flatMap((p) => p.items) ?? []).filter((i) => ids.has(i.conversation.inbox_id))
  }, [list.data, mailBoxes])
  const rows = useMemo(() => items.map((i) => ({ id: i.conversation.id })), [items])

  const open = (item: DraftItem) => {
    if (item.composed) onCompose(item)
    else onOpen(item.conversation.id, item.draft.send_error ? item.draft.id : undefined)
  }
  const browsing = !currentId
  const { cursorId } = useListCursor(
    rows,
    currentId,
    (id) => {
      const item = items.find((i) => i.conversation.id === id)
      if (item) open(item)
    },
    active,
    scroller,
    browsing,
    browsing
  )

  return (
    <nav
      aria-label={t`Drafts`}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
      data-testid="mail-list"
    >
      <div ref={scroller} className="flex flex-1 flex-col" data-testid="list">
        <ul className="m-0 flex list-none flex-col p-0" data-testid="list-box" aria-busy={list.isPending}>
          {list.isPending ? (
            <ListSkeleton rows={4} />
          ) : (
            items.map((item) => (
              <DraftRow
                key={item.draft.id}
                item={item}
                current={item.conversation.id === currentId}
                cursor={item.conversation.id === cursorId}
                showInbox={box === "all"}
                onOpen={() => open(item)}
              />
            ))
          )}
        </ul>
        {!list.isPending && items.length === 0 && !list.hasNextPage && (
          <EmptyView
            testId="list-empty"
            title={<Trans>You have no drafts. Mail you start writing is kept here.</Trans>}
          />
        )}
        {list.hasNextPage && (
          <div className="flex justify-center p-3">
            <Button
              variant="line"
              size="bar"
              onClick={() => void list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
            >
              <Trans>Load more</Trans>
            </Button>
          </div>
        )}
        <ErrorLine error={list.error} className="px-4 py-2" />
      </div>
    </nav>
  )
}
