import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { AlarmClockIcon, CheckCheckIcon, CheckIcon, InboxIcon, MessageSquareIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { IconButton } from "@/components/IconButton"
import { ProductMark } from "@/components/ProductMark"
import { Checkbox } from "@/components/ui/checkbox"
import type { FeedChange } from "@/features/notifications/feedState"
import { FeedSnoozeMenu } from "@/features/notifications/FeedSnooze"
import { FeedSwipe } from "@/features/notifications/FeedSwipe"
import {
  EVENT_ICONS,
  subjectInbox,
  useFeedHref,
  useSendAt,
  useContactName,
  useFeedTitle,
  useSlaText,
  useSubject,
} from "@/features/notifications/feedText"
import type { FeedItem } from "@/features/notifications/queries"
import type { Selection } from "@/hooks/use-selection"
import { formatRelative, formatWhen } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { useSourceText } from "@/lib/source"
import { cn } from "@/lib/utils"

export type RowCommon = {
  selection: Selection
  cursorId: string | null
  change: FeedChange
  snoozing: string | null
  onSnoozing: (id: string | null) => void
  onOpen: (items: FeedItem[]) => void
  onMark: (items: FeedItem[]) => void
}

function Pick({ label, items, selection }: { label: string; items: FeedItem[]; selection: Selection }) {
  const picked = items.filter((i) => selection.has(i.id)).length
  return (
    <span className="relative z-1 -my-2.5 -ms-2.5 grid size-10 shrink-0 place-items-center">
      <Checkbox
        aria-label={label}
        checked={picked > 0 && picked === items.length}
        indeterminate={picked > 0 && picked < items.length}
        onCheckedChange={(_, { event }) => {
          if (items.length === 1) return selection.toggle(items[0].id, event instanceof MouseEvent && event.shiftKey)
          const on = picked < items.length
          for (const i of items) if (selection.has(i.id) !== on) selection.toggle(i.id)
        }}
      />
    </span>
  )
}

function UnreadDot({ unread }: { unread: boolean }) {
  return <span aria-hidden className={cn("mt-2 size-1.5 shrink-0 rounded-full", unread && "bg-primary")} />
}

function When({ item }: { item: FeedItem }) {
  const { i18n } = useLingui()
  const now = useMinute()
  if (item.state === "snoozed") {
    const until = item.snoozed_until ? formatWhen(item.snoozed_until, i18n.locale) : ""
    return (
      <span className="text-xs whitespace-nowrap text-muted-foreground">
        {until ? <Trans>until {until}</Trans> : <Trans>until the contact writes</Trans>}
      </span>
    )
  }
  const at = item.returned_at ?? item.created_at
  return (
    <time dateTime={at} className="text-xs text-muted-foreground tabular-nums">
      {formatRelative(at, i18n.locale, now)}
    </time>
  )
}

function End({ items, id, common }: { items: FeedItem[]; id: string; common: RowCommon }) {
  const { t } = useLingui()
  const unread = items.some((i) => !i.read)
  const done = items.every((i) => i.state === "done")
  const open = common.snoozing === id
  const hover = "md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
  return (
    <span className="relative z-1 -my-1 flex h-7 shrink-0 items-center gap-1">
      <span className={cn("flex items-center gap-0.5 max-md:hidden", open ? "opacity-100" : hover)}>
        {unread && (
          <IconButton label={t`Mark as read`} onClick={() => common.onMark(items)}>
            <CheckCheckIcon />
          </IconButton>
        )}
        <FeedSnoozeMenu
          items={items}
          change={common.change}
          open={open}
          onOpenChange={(on) => common.onSnoozing(on ? id : null)}
          button={
            <IconButton label={t`Snooze`}>
              <AlarmClockIcon />
            </IconButton>
          }
        />
        {done ? (
          <IconButton label={t`Move to the inbox`} onClick={() => void common.change.toInbox(items)}>
            <InboxIcon />
          </IconButton>
        ) : (
          <IconButton label={t`Done`} onClick={() => void common.change.done(items)}>
            <CheckIcon />
          </IconButton>
        )}
      </span>
      <When item={items[0]} />
    </span>
  )
}

function Place({ item, about }: { item: FeedItem; about: (string | undefined)[] }) {
  const products = useProducts()
  const inbox = subjectInbox(item)
  const product = inbox ? productOf(products, inbox) : undefined
  const parts = [product?.inbox.name, ...about].filter(Boolean).join(" · ")
  if (!parts) return null
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {product && <ProductMark inbox={product.inbox} size="xs" />}
      <span className="truncate" dir="auto">
        {parts}
      </span>
    </span>
  )
}

function Returned() {
  return (
    <span className="ms-2 inline-flex items-center gap-1 rounded-full border px-1.5 align-middle text-xs leading-5 font-normal text-muted-foreground">
      <AlarmClockIcon aria-hidden className="size-3" />
      <Trans>Back from snooze</Trans>
    </span>
  )
}

export function ItemRow({ item, nested, ...common }: RowCommon & { item: FeedItem; nested?: boolean }) {
  const { t } = useLingui()
  const title = useFeedTitle()
  const sla = useSlaText()
  const sendAt = useSendAt()
  const href = useFeedHref()(item)
  const Icon = EVENT_ICONS[item.event]
  const text = title(item)
  const about = item.conversation
    ? item.conversation.subject || item.conversation.contact.name
    : (item.discussion?.title ?? item.broadcast?.name)
  const row = (
    <div
      data-row-id={item.id}
      className={cn(
        "group relative flex items-start gap-3 py-3 pe-4 hover:bg-muted/50",
        nested ? "ps-11 sm:ps-[4.5rem]" : "ps-4",
        !item.read && !nested && "bg-unread",
        (common.cursorId === item.id || common.selection.has(item.id)) && "bg-muted"
      )}
    >
      {!nested && <Pick label={t`Select ${text}`} items={[item]} selection={common.selection} />}
      <UnreadDot unread={!item.read} />
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span>
          {href ? (
            <Link
              to={href}
              onClick={(e) => {
                e.preventDefault()
                common.onOpen([item])
              }}
              className={cn(
                "outline-none after:absolute after:inset-0 focus-visible:underline",
                !item.read && "font-medium"
              )}
            >
              {text}
            </Link>
          ) : (
            <span className={cn(!item.read && "font-medium")}>{text}</span>
          )}
          {item.returned_at && item.state === "inbox" && <Returned />}
        </span>
        {item.text && (
          <span
            dir="auto"
            className={cn(
              "line-clamp-2 text-sm text-muted-foreground",
              item.event === "mentioned" ? "border-s-2 ps-2 text-foreground" : "italic"
            )}
          >
            {item.event === "mentioned" ? item.text : `“${item.text}”`}
          </span>
        )}
        <Place item={item} about={nested ? [sla(item)] : [about, sla(item), sendAt(item)]} />
      </span>
      <End items={[item]} id={item.id} common={common} />
    </div>
  )
  if (nested) return <li>{row}</li>
  return (
    <li className="border-t first:border-t-0">
      <FeedSwipe items={[item]} change={common.change} onMark={common.onMark}>
        {row}
      </FeedSwipe>
    </li>
  )
}

export function GroupRow({ items, ...common }: RowCommon & { items: FeedItem[] }) {
  const { t } = useLingui()
  const contact = useContactName()
  const subject = useSubject()
  const sources = useSourceText()
  const first = items[0]
  const conversation = first.conversation
  const unread = items.some((i) => !i.read)
  const title = subject(first)
  const count = items.length
  const href = useFeedHref()
  const channel = conversation?.channel_kind ? sources[conversation.channel_kind] : undefined
  return (
    <li className={cn("border-t first:border-t-0", unread && "bg-unread")}>
      <FeedSwipe items={items} change={common.change} onMark={common.onMark} className={cn(unread && "bg-unread")}>
        <div className="group relative flex items-start gap-3 px-4 pt-3 pb-1 hover:bg-muted/50">
          <Pick label={t`Select ${title}`} items={items} selection={common.selection} />
          <UnreadDot unread={unread} />
          <MessageSquareIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <Link
                to={href(first) ?? ""}
                dir="auto"
                onClick={(e) => {
                  e.preventDefault()
                  common.onOpen(items)
                }}
                className={cn(
                  "min-w-0 truncate outline-none after:absolute after:inset-0 focus-visible:underline",
                  unread && "font-medium"
                )}
              >
                {title}
              </Link>
              <span className="rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums">
                <Plural value={count} one="# notification" other="# notifications" />
              </span>
            </span>
            <Place item={first} about={[conversation?.subject ? contact(first) : undefined, channel]} />
          </span>
          <End items={items} id={`group:${first.id}`} common={common} />
        </div>
      </FeedSwipe>
      <ul aria-label={title}>
        {items.map((it) => (
          <ItemRow key={it.id} item={it} nested {...common} />
        ))}
      </ul>
    </li>
  )
}
