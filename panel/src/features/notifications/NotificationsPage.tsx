import { Trans, useLingui } from "@lingui/react/macro"
import { BellIcon, CheckCheckIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { useListCursor } from "@/features/inbox/listCursor"
import { arrange, useFeedAddress } from "@/features/notifications/feedAddress"
import { FeedNav } from "@/features/notifications/FeedNav"
import { GroupRow, ItemRow, type RowCommon } from "@/features/notifications/FeedRows"
import { useFeedChange, useFeedCounts } from "@/features/notifications/feedState"
import { REASON_EVENTS, useDay, useFeedHref } from "@/features/notifications/feedText"
import { FeedToolbar } from "@/features/notifications/FeedToolbar"
import { useFeed, useMarkFeedRead, type FeedItem } from "@/features/notifications/queries"
import { useSelection } from "@/hooks/use-selection"
import { usePageActions } from "@/lib/pageActions"
import { useProducts } from "@/lib/products"
import { SHORTCUTS } from "@/lib/shortcuts"

const GROUPED_KEY = "yuva.feed-grouped"

function readGrouped() {
  try {
    return localStorage.getItem(GROUPED_KEY) !== "off"
  } catch {
    return true
  }
}

function Empty({ state, unread }: { state: string; unread: boolean }) {
  if (state === "snoozed")
    return (
      <EmptyPage
        icon={<BellIcon />}
        title={<Trans>Nothing snoozed</Trans>}
        text={<Trans>Snoozed notifications wait here and come back to your inbox, unread, when it is time.</Trans>}
      />
    )
  if (state === "done")
    return (
      <EmptyPage
        icon={<BellIcon />}
        title={<Trans>Nothing done yet</Trans>}
        text={<Trans>Notifications you mark done move here. You can move them back to the inbox.</Trans>}
      />
    )
  return (
    <EmptyPage
      icon={<BellIcon />}
      title={unread ? <Trans>Nothing unread</Trans> : <Trans>No notifications yet</Trans>}
      text={
        <Trans>
          When a conversation is assigned to you, someone mentions you or something needs you, it shows up here.
        </Trans>
      }
    />
  )
}

export function NotificationsPage() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const address = useFeedAddress()
  const products = useProducts() ?? []
  const day = useDay()
  const feed = useFeed({
    events: address.show === "all" ? [] : REASON_EVENTS[address.show],
    unread: address.unread && address.state === "inbox",
    state: address.state,
    product: address.product,
  })
  const counts = useFeedCounts().data
  const mark = useMarkFeedRead()
  const change = useFeedChange()
  const href = useFeedHref()
  const [grouped, setGrouped] = useState(readGrouped)
  const [snoozing, setSnoozing] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const items = feed.data?.pages.flatMap((p) => p.items) ?? []
  const left = feed.data?.pages[0]?.unread ?? counts?.unread ?? 0
  const total = feed.data?.pages[0]?.total
  const days = arrange(items, grouped, day)
  const rows = days.flatMap((d) => d.entries.flatMap((e) => e.items))
  const selection = useSelection(
    rows.map((r) => r.id),
    `${address.state}:${address.show}:${address.product}:${address.unread}`
  )
  const chosen = rows.filter((r) => selection.has(r.id))
  const markItems = (list: FeedItem[]) => {
    const ids = list.filter((i) => !i.read).map((i) => i.id)
    for (let n = 0; n < ids.length; n += 100) mark.mutate({ ids: ids.slice(n, n + 100) })
  }
  const open = (list: FeedItem[]) => {
    markItems(list)
    const to = href(list[0])
    if (to) void navigate(to)
  }
  const { cursorId } = useListCursor(
    rows,
    null,
    (id) => {
      const row = rows.find((r) => r.id === id)
      if (row) open([row])
    },
    true,
    scroller,
    true,
    true
  )
  const target = () => (selection.count > 0 ? chosen : rows.filter((r) => r.id === cursorId))
  const finish = () => {
    const list = target()
    const run = address.state === "done" ? change.toInbox : change.done
    if (list.length) void run(list).then(selection.stop)
  }
  const markAll = () => mark.mutate({ all: true })
  usePageActions({
    title: t`Notifications`,
    actions: [
      {
        id: "select-row",
        label: t`Select the notification under the cursor`,
        keys: SHORTCUTS.select,
        run: () => cursorId && selection.toggle(cursorId),
      },
      {
        id: "mark-read",
        label: t`Mark the selected or the one under the cursor as read`,
        keys: SHORTCUTS.unread,
        run: () => {
          markItems(target())
          selection.stop()
        },
      },
      {
        id: "snooze",
        label: t`Snooze the selected or the one under the cursor`,
        keys: SHORTCUTS.snooze,
        run: () => {
          if (selection.count > 0) setSnoozing("selection")
          else if (cursorId) setSnoozing(rows.find((r) => r.id === cursorId)?.id ?? null)
        },
      },
      {
        id: "done",
        label:
          address.state === "done"
            ? t`Move the selected or the one under the cursor to the inbox`
            : t`Mark the selected or the one under the cursor done`,
        keys: SHORTCUTS.close,
        run: finish,
      },
      ...(left > 0 ? [{ id: "mark-all-read", label: t`Mark all as read`, run: markAll }] : []),
    ],
  })
  const common: RowCommon = {
    selection,
    cursorId,
    change,
    snoozing,
    onSnoozing: setSnoozing,
    onOpen: open,
    onMark: markItems,
  }
  return (
    <Page
      title={t`Notifications`}
      heading={t`Notifications`}
      note={left > 0 ? t`${left} unread` : undefined}
      tabs={<FeedNav address={address} counts={counts} products={products} />}
      actions={
        left > 0 && (
          <Button variant="outline" onClick={markAll} disabled={mark.isPending}>
            <CheckCheckIcon data-icon="inline-start" />
            <Trans>Mark all as read</Trans>
          </Button>
        )
      }
    >
      <ErrorAlert error={!feed.data && feed.error} onRetry={() => void feed.refetch()} />
      <section ref={scroller} aria-label={t`Notifications`} className="overflow-hidden rounded-lg border">
        <FeedToolbar
          address={address}
          left={left}
          total={total}
          chosen={chosen}
          change={change}
          snoozing={snoozing === "selection"}
          onSnoozing={(on) => setSnoozing(on ? "selection" : null)}
          selection={selection}
          grouped={grouped}
          onGrouped={(on) => {
            setGrouped(on)
            try {
              localStorage.setItem(GROUPED_KEY, on ? "on" : "off")
            } catch {
              return
            }
          }}
          products={products}
          onMarkSelected={() => {
            markItems(chosen)
            selection.stop()
          }}
          onGo={(to) => void navigate(to)}
        />
        {feed.isPending ? (
          <RowSkeletons count={6} />
        ) : rows.length === 0 ? (
          <Empty state={address.state} unread={address.unread} />
        ) : (
          days.map((d) => (
            <div key={d.label}>
              <h2 className="border-b bg-band px-4 py-1.5 text-xs font-medium text-muted-foreground [&:not(:first-child)]:border-t">
                {d.label}
              </h2>
              <ul>
                {d.entries.map((e) =>
                  e.group ? (
                    <GroupRow key={e.key} items={e.items} {...common} />
                  ) : (
                    <ItemRow key={e.key} item={e.items[0]} {...common} />
                  )
                )}
              </ul>
            </div>
          ))
        )}
        <footer className="flex min-h-12 items-center gap-3 border-t bg-band px-4 py-2 text-xs text-muted-foreground">
          <span className="flex-1">
            <Trans>Notifications are kept for 90 days.</Trans>
          </span>
          {feed.hasNextPage && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void feed.fetchNextPage()}
              disabled={feed.isFetchingNextPage}
            >
              <Trans>Show more</Trans>
            </Button>
          )}
        </footer>
      </section>
      <p className="text-center text-xs text-muted-foreground">
        {grouped ? (
          <Trans>
            Opening a notification opens what it is about and marks it read. Notifications of one conversation share a
            row.
          </Trans>
        ) : (
          <Trans>Opening a notification opens what it is about and marks it read.</Trans>
        )}
      </p>
    </Page>
  )
}
