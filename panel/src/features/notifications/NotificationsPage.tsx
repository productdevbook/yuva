import { Trans, useLingui } from "@lingui/react/macro"
import { BellIcon, CheckCheckIcon, InboxIcon, Settings2Icon } from "lucide-react"
import { useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SideNav } from "@/components/SideNav"
import { Button } from "@/components/ui/button"
import { useListCursor } from "@/features/inbox/listCursor"
import {
  isReason,
  REASON_EVENTS,
  REASON_ICONS,
  REASONS,
  reasonOf,
  useDay,
  useReasonNames,
} from "@/features/notifications/feedText"
import { feedHref, GroupRow, ItemRow } from "@/features/notifications/FeedRows"
import { FeedToolbar, type FeedAddress } from "@/features/notifications/FeedToolbar"
import { useFeed, useFeedUnreadItems, useMarkFeedRead, type FeedItem } from "@/features/notifications/queries"
import { useSelection } from "@/hooks/use-selection"
import { usePageActions } from "@/lib/pageActions"
import { productOf, useProducts } from "@/lib/products"
import { SHORTCUTS } from "@/lib/shortcuts"

const GROUPED_KEY = "yuva.feed-grouped"

function readGrouped() {
  try {
    return localStorage.getItem(GROUPED_KEY) !== "off"
  } catch {
    return true
  }
}

function useFeedAddress(): FeedAddress {
  const [params] = useSearchParams()
  const shown = params.get("show")
  const here = {
    show: isReason(shown) ? shown : "all",
    unread: params.get("unread") === "1",
    product: params.get("product") ?? "",
  }
  return {
    ...here,
    at: (patch) => {
      const next = { ...here, ...patch }
      const q = new URLSearchParams()
      if (next.show !== "all") q.set("show", next.show)
      if (next.product) q.set("product", next.product)
      if (next.unread) q.set("unread", "1")
      const s = q.toString()
      return s ? `/notifications?${s}` : "/notifications"
    },
  }
}

type Entry = { key: string; items: FeedItem[]; group: boolean }

function arrange(items: FeedItem[], grouped: boolean, day: (iso: string) => string) {
  const days: { label: string; entries: Entry[] }[] = []
  for (const it of items) {
    const label = day(it.created_at)
    if (days.at(-1)?.label !== label) days.push({ label, entries: [] })
    const entries = days.at(-1)!.entries
    const same = grouped ? entries.find((e) => e.items[0].conversation.id === it.conversation.id) : undefined
    if (same) same.items.push(it)
    else entries.push({ key: it.id, items: [it], group: false })
  }
  for (const d of days) for (const e of d.entries) e.group = e.items.length > 1
  return days
}

export function NotificationsPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const address = useFeedAddress()
  const reasons = useReasonNames()
  const products = useProducts() ?? []
  const day = useDay()
  const feed = useFeed(
    address.show === "all" ? [] : REASON_EVENTS[address.show as keyof typeof REASON_EVENTS],
    address.unread
  )
  const unreadItems = useFeedUnreadItems().data?.items ?? []
  const mark = useMarkFeedRead()
  const [grouped, setGrouped] = useState(readGrouped)
  const scroller = useRef<HTMLDivElement>(null)
  const productOfItem = (i: FeedItem) => productOf(products, i.conversation.inbox_id)?.id ?? ""
  const items = (feed.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (i) => !address.product || productOfItem(i) === address.product
  )
  const left = feed.data?.pages[0]?.unread ?? 0
  const days = arrange(items, grouped, day)
  const rows = days.flatMap((d) => d.entries.flatMap((e) => e.items))
  const scope = `${address.show}:${address.product}:${address.unread}`
  const selection = useSelection(
    rows.map((r) => r.id),
    scope
  )
  const markItems = (list: FeedItem[]) => {
    const ids = list.filter((i) => !i.read).map((i) => i.id)
    for (let n = 0; n < ids.length; n += 100) mark.mutate({ ids: ids.slice(n, n + 100) })
  }
  const open = (list: FeedItem[]) => {
    markItems(list)
    void navigate(feedHref(list[0]))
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
  const markSelected = () => {
    markItems(rows.filter((r) => selection.has(r.id)))
    selection.stop()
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
          if (selection.count > 0) return markSelected()
          const row = rows.find((r) => r.id === cursorId)
          if (row) markItems([row])
        },
      },
      ...(left > 0 ? [{ id: "mark-all-read", label: t`Mark all as read`, run: markAll }] : []),
    ],
  })
  const count = (list: FeedItem[]) => list.length || undefined
  const current = address.product ? `p:${address.product}` : address.show
  const common = { selection, cursorId, onOpen: open, onMark: markItems }
  return (
    <Page
      title={t`Notifications`}
      heading={t`Notifications`}
      note={left > 0 ? t`${left} unread` : undefined}
      tabs={
        <SideNav
          label={t`Notifications`}
          current={current}
          groups={[
            {
              items: [
                {
                  key: "all",
                  to: address.at({ show: "all", product: "" }),
                  label: t`Inbox`,
                  icon: <InboxIcon />,
                  count: left || undefined,
                },
              ],
            },
            {
              label: t`Reason`,
              items: REASONS.map((r) => {
                const Icon = REASON_ICONS[r]
                return {
                  key: r,
                  to: address.at({ show: r, product: "" }),
                  label: reasons[r],
                  icon: <Icon />,
                  count: count(unreadItems.filter((i) => reasonOf(i.event) === r)),
                }
              }),
            },
            ...(products.length > 1
              ? [
                  {
                    label: t`Products`,
                    items: products.map((p) => ({
                      key: `p:${p.id}`,
                      to: address.at({ show: "all", product: p.id }),
                      label: p.inbox.name,
                      icon: <ProductMark inbox={p.inbox} size="sm" className="size-4 text-[10px]" />,
                      count: count(unreadItems.filter((i) => productOfItem(i) === p.id)),
                    })),
                  },
                ]
              : []),
            {
              items: [
                {
                  key: "settings",
                  to: "/settings/notifications",
                  label: t`Notification settings`,
                  icon: <Settings2Icon />,
                },
              ],
            },
          ]}
        />
      }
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
          onMarkSelected={markSelected}
          onGo={(to) => void navigate(to)}
        />
        {feed.isPending ? (
          <RowSkeletons count={6} />
        ) : rows.length === 0 ? (
          <EmptyPage
            icon={<BellIcon />}
            title={address.unread ? <Trans>Nothing unread</Trans> : <Trans>No notifications yet</Trans>}
            text={
              <Trans>
                When a conversation is assigned to you, someone mentions you or something needs you, it shows up here.
              </Trans>
            }
          />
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
            Opening a notification opens its conversation and marks it read. Notifications of one conversation share a
            row.
          </Trans>
        ) : (
          <Trans>Opening a notification opens its conversation and marks it read.</Trans>
        )}
      </p>
    </Page>
  )
}
