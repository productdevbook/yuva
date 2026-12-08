import { Plural, useLingui } from "@lingui/react/macro"
import { CheckCheckIcon, MessageSquareIcon } from "lucide-react"
import { Link } from "react-router"

import { IconButton } from "@/components/IconButton"
import { ProductMark } from "@/components/ProductMark"
import { Checkbox } from "@/components/ui/checkbox"
import { EVENT_ICONS, useContactName, useFeedTitle } from "@/features/notifications/feedText"
import type { FeedItem } from "@/features/notifications/queries"
import type { Selection } from "@/hooks/use-selection"
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"

export const feedHref = (item: FeedItem) => `/inbox/${item.conversation.id}`

type Common = {
  selection: Selection
  cursorId: string | null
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

function End({ at, items, onMark }: { at: string; items: FeedItem[]; onMark: Common["onMark"] }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const unread = items.some((i) => !i.read)
  return (
    <span className="relative z-1 -my-1 flex h-7 shrink-0 items-center gap-1">
      {unread && (
        <IconButton
          label={t`Mark as read`}
          className="max-md:hidden md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
          onClick={() => onMark(items)}
        >
          <CheckCheckIcon />
        </IconButton>
      )}
      <time dateTime={at} className="text-xs text-muted-foreground tabular-nums">
        {formatRelative(at, i18n.locale, now)}
      </time>
    </span>
  )
}

function Place({ item, about }: { item: FeedItem; about?: string }) {
  const products = useProducts()
  const product = productOf(products, item.conversation.inbox_id)
  const parts = [product?.inbox.name, about].filter(Boolean).join(" · ")
  if (!parts) return null
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {product && <ProductMark inbox={product.inbox} size="sm" className="size-4 text-[10px]" />}
      <span className="truncate" dir="auto">
        {parts}
      </span>
    </span>
  )
}

export function ItemRow({
  item,
  nested,
  selection,
  cursorId,
  onOpen,
  onMark,
}: Common & { item: FeedItem; nested?: boolean }) {
  const { t } = useLingui()
  const title = useFeedTitle()
  const Icon = EVENT_ICONS[item.event]
  const text = title(item)
  const about = item.conversation.subject || item.conversation.contact.name
  return (
    <li
      data-row-id={item.id}
      className={cn(
        "group relative flex items-start gap-3 py-3 pe-4 hover:bg-muted/50",
        nested ? "ps-11 sm:ps-[4.5rem]" : "ps-4 border-t first:border-t-0",
        !item.read && !nested && "bg-unread",
        (cursorId === item.id || selection.has(item.id)) && "bg-muted"
      )}
    >
      {!nested && <Pick label={t`Select ${text}`} items={[item]} selection={selection} />}
      <UnreadDot unread={!item.read} />
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          to={feedHref(item)}
          onClick={(e) => {
            e.preventDefault()
            onOpen([item])
          }}
          className={cn(
            "outline-none after:absolute after:inset-0 focus-visible:underline",
            !item.read && "font-medium"
          )}
        >
          {text}
        </Link>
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
        {!nested && <Place item={item} about={about} />}
      </span>
      <End at={item.created_at} items={[item]} onMark={onMark} />
    </li>
  )
}

export function GroupRow({ items, ...common }: Common & { items: FeedItem[] }) {
  const { t } = useLingui()
  const contact = useContactName()
  const first = items[0]
  const conversation = first.conversation
  const unread = items.some((i) => !i.read)
  const title = conversation.subject || contact(first)
  const count = items.length
  return (
    <li className={cn("border-t first:border-t-0", unread && "bg-unread")}>
      <div className="group relative flex items-start gap-3 px-4 pt-3 pb-1 hover:bg-muted/50">
        <Pick label={t`Select ${title}`} items={items} selection={common.selection} />
        <UnreadDot unread={unread} />
        <MessageSquareIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <Link
              to={feedHref(first)}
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
          <Place item={first} about={conversation.subject ? contact(first) : undefined} />
        </span>
        <End at={first.created_at} items={items} onMark={common.onMark} />
      </div>
      <ul aria-label={title}>
        {items.map((it) => (
          <ItemRow key={it.id} item={it} nested {...common} />
        ))}
      </ul>
    </li>
  )
}
