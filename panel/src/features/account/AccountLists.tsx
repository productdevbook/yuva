import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import {
  threadOnPage,
  useMarkNotificationsRead,
  useReaderDiscussions,
  useReaderNotifications,
  useUnfollow,
} from "@/features/account/queries"
import { pageLabel, useAuthorName } from "@/features/discussions/text"
import { SwitchField } from "@/features/settings/inputs"
import type { ReaderDiscussion, ReaderNotification } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

type Pages = {
  isPending: boolean
  error: unknown
  refetch: () => unknown
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => unknown
}

function Rows({
  list,
  count,
  empty,
  children,
}: {
  list: Pages
  count: number
  empty: React.ReactNode
  children: React.ReactNode
}) {
  if (list.isPending) return <RowSkeletons count={3} />
  if (list.error && count === 0) return <ListError error={list.error} onRetry={() => void list.refetch()} />
  if (count === 0) return <EmptyPage title={empty} />
  return (
    <>
      <ul className="text-sm">{children}</ul>
      {list.hasNextPage && (
        <Button
          variant="outline"
          className="self-start"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          <Trans>Load more</Trans>
        </Button>
      )}
    </>
  )
}

function NotificationRow({ n, onOpen }: { n: ReaderNotification; onOpen: () => void }) {
  const { i18n } = useLingui()
  const nameOf = useAuthorName()
  const who = n.author ? nameOf(n.author) : ""
  const title = n.title
  return (
    <li className="border-b last:border-b-0">
      <a
        href={threadOnPage(n.page, n.discussion_id)}
        target="_blank"
        rel="noreferrer"
        onClick={onOpen}
        className="flex flex-col gap-0.5 py-3 hover:underline"
      >
        <span className={cn("wrap-anywhere", !n.read_at && "font-medium")}>
          {n.kind === "answer" ? (
            <Trans>
              An answer was accepted in <span>{title}</span>
            </Trans>
          ) : who ? (
            <Trans>
              {who} replied in <span>{title}</span>
            </Trans>
          ) : (
            <Trans>
              New reply in <span>{title}</span>
            </Trans>
          )}
        </span>
        {n.excerpt && <span className="line-clamp-2 text-muted-foreground">{n.excerpt}</span>}
        <span className="text-muted-foreground">
          {n.inbox_name} · {formatRelative(n.created_at, i18n.locale)}
        </span>
      </a>
    </li>
  )
}

export function Notifications() {
  const [unreadOnly, setUnreadOnly] = useState(true)
  const list = useReaderNotifications(unreadOnly)
  const read = useMarkNotificationsRead()
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <>
      <SwitchField id="unread-only" label={<Trans>Unread only</Trans>} checked={unreadOnly} onChange={setUnreadOnly} />
      {(list.data?.pages[0]?.unread ?? 0) > 0 && (
        <Button
          variant="outline"
          className="self-start"
          disabled={read.isPending}
          onClick={() => read.mutate(undefined)}
        >
          <Trans>Mark all as read</Trans>
        </Button>
      )}
      <Rows
        list={list}
        count={items.length}
        empty={unreadOnly ? <Trans>Nothing unread.</Trans> : <Trans>No notifications in the last 90 days.</Trans>}
      >
        {items.map((n) => (
          <NotificationRow key={n.id} n={n} onOpen={() => !n.read_at && read.mutate([n.id])} />
        ))}
      </Rows>
    </>
  )
}

function DiscussionRow({ d, onUnfollow }: { d: ReaderDiscussion; onUnfollow?: () => void }) {
  const { t, i18n } = useLingui()
  const state =
    d.state === "hidden"
      ? t`Hidden by the team`
      : d.state === "pending"
        ? t`Waiting for approval`
        : d.answered
          ? t`Answered`
          : d.locked
            ? t`Locked`
            : t`Open`
  return (
    <li className="flex items-center gap-3 border-b py-3 last:border-b-0">
      <a
        href={threadOnPage(d.page, d.id)}
        target="_blank"
        rel="noreferrer"
        className="flex min-w-0 flex-1 flex-col gap-0.5 hover:underline"
      >
        <span className="truncate font-medium">{d.title}</span>
        <span className="truncate text-muted-foreground">
          {d.inbox_name} · {pageLabel(d.page, d.page_title)}
        </span>
        <span className="truncate text-muted-foreground">
          {state} · {d.started ? <Trans>You started it</Trans> : <Trans>You replied</Trans>} ·{" "}
          <Plural value={d.votes} one="# vote" other="# votes" /> ·{" "}
          <Plural value={d.reply_count} one="# reply" other="# replies" /> ·{" "}
          {formatRelative(d.last_activity_at, i18n.locale)}
        </span>
      </a>
      {onUnfollow && (
        <Button variant="outline" size="sm" onClick={onUnfollow}>
          <Trans>Unfollow</Trans>
        </Button>
      )}
    </li>
  )
}

export function Discussions({ kind }: { kind: "discussions" | "following" }) {
  const errorText = useErrorText()
  const list = useReaderDiscussions(kind)
  const unfollow = useUnfollow()
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <Rows
      list={list}
      count={items.length}
      empty={
        kind === "discussions" ? (
          <Trans>You have not written in any discussion yet.</Trans>
        ) : (
          <Trans>You follow no discussions. You follow the ones you start or reply to.</Trans>
        )
      }
    >
      {items.map((d) => (
        <DiscussionRow
          key={d.id}
          d={d}
          onUnfollow={
            kind === "following" ? () => unfollow.mutate(d.id, { onError: (e) => toast(errorText(e)) }) : undefined
          }
        />
      ))}
    </Rows>
  )
}
