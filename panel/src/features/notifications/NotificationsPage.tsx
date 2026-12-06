import { Trans, useLingui } from "@lingui/react/macro"
import {
  AtSignIcon,
  BellIcon,
  CheckIcon,
  ClockAlertIcon,
  ForwardIcon,
  MailWarningIcon,
  UserRoundPlusIcon,
  type LucideIcon,
} from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SideNav } from "@/components/SideNav"
import { Button } from "@/components/ui/button"
import { useFeed, useMarkFeedRead, type FeedEvent, type FeedItem } from "@/features/notifications/queries"
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"

const FILTERS: Record<string, FeedEvent[]> = {
  all: [],
  assigned: ["assigned_to_me"],
  mentions: ["mentioned"],
  forwards: ["forward_answer", "mail_forwarded"],
  problems: ["sla_breached", "scheduled_send_failed"],
}

const ICONS: Record<FeedEvent, LucideIcon> = {
  assigned_to_me: UserRoundPlusIcon,
  mentioned: AtSignIcon,
  forward_answer: ForwardIcon,
  mail_forwarded: ForwardIcon,
  sla_breached: ClockAlertIcon,
  scheduled_send_failed: MailWarningIcon,
}

function useTitle() {
  const { t } = useLingui()
  return (item: FeedItem) => {
    const who = item.actor
    const contact = item.conversation.contact.name || item.conversation.contact.email || t`a contact`
    switch (item.event) {
      case "assigned_to_me":
        return who
          ? t`${who} assigned ${contact}’s conversation to you`
          : t`${contact}’s conversation was assigned to you`
      case "mentioned":
        return who ? t`${who} mentioned you` : t`You were mentioned`
      case "forward_answer":
        return who ? t`${who} answered your forward` : t`Your forward was answered`
      case "mail_forwarded":
        return t`A mail filter forwarded ${contact}’s e-mail to you`
      case "sla_breached":
        return t`An SLA target was missed in ${contact}’s conversation`
      case "scheduled_send_failed":
        return t`Your scheduled message to ${contact} was not sent`
    }
  }
}

function useDay() {
  const { t } = useLingui()
  const now = new Date(useMinute())
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return (iso: string) => {
    const at = Date.parse(iso)
    if (at >= start) return t`Today`
    if (at >= start - 86_400_000) return t`Yesterday`
    if (at >= start - 6 * 86_400_000) return t`This week`
    return t`Earlier`
  }
}

function Row({ item }: { item: FeedItem }) {
  const { i18n } = useLingui()
  const now = useMinute()
  const navigate = useNavigate()
  const products = useProducts()
  const mark = useMarkFeedRead()
  const title = useTitle()
  const Icon = ICONS[item.event]
  const product = productOf(products, item.conversation.inbox_id)
  return (
    <li className={cn("border-t first:border-t-0", !item.read && "bg-unread")}>
      <Link
        to={`/inbox/${item.conversation.id}`}
        onClick={(e) => {
          e.preventDefault()
          if (!item.read) mark.mutate({ ids: [item.id] })
          void navigate(`/inbox/${item.conversation.id}`)
        }}
        className="flex items-start gap-3 px-4 py-3 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span
          aria-hidden
          className={cn("mt-2 size-2 shrink-0 rounded-full", item.read ? "bg-transparent" : "bg-primary")}
        />
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn(!item.read && "font-semibold")}>{title(item)}</span>
          <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            {product && <ProductMark inbox={product.inbox} size="sm" />}
            <span className="truncate">
              {item.text ? `“${item.text}”` : item.conversation.subject || product?.inbox.name}
            </span>
          </span>
        </span>
        <time dateTime={item.created_at} className="shrink-0 text-xs text-muted-foreground">
          {formatRelative(item.created_at, i18n.locale, now)}
        </time>
      </Link>
    </li>
  )
}

export function NotificationsPage() {
  const { t } = useLingui()
  const [params] = useSearchParams()
  const filter = params.get("show") ?? "all"
  const unread = params.get("unread") === "1"
  const events = FILTERS[filter] ?? []
  const feed = useFeed(events, unread)
  const mark = useMarkFeedRead()
  const day = useDay()
  const items = feed.data?.pages.flatMap((p) => p.items) ?? []
  const left = feed.data?.pages[0]?.unread ?? 0
  const at = (show: string, u = unread) => {
    const q = new URLSearchParams()
    if (show !== "all") q.set("show", show)
    if (u) q.set("unread", "1")
    const s = q.toString()
    return s ? `/notifications?${s}` : "/notifications"
  }
  const groups: { label: string; items: FeedItem[] }[] = []
  for (const it of items) {
    const label = day(it.created_at)
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] })
    groups.at(-1)?.items.push(it)
  }
  return (
    <Page
      title={t`Notifications`}
      tabs={
        <SideNav
          label={t`Notifications`}
          current={filter}
          groups={[
            {
              items: [
                { key: "all", to: at("all"), label: t`All` },
                { key: "assigned", to: at("assigned"), label: t`Assigned to you` },
                { key: "mentions", to: at("mentions"), label: t`Mentions` },
                { key: "forwards", to: at("forwards"), label: t`Forwards` },
                { key: "problems", to: at("problems"), label: t`Missed and failed` },
              ],
            },
          ]}
        />
      }
      actions={
        left > 0 && (
          <Button variant="outline" onClick={() => mark.mutate({ all: true })} disabled={mark.isPending}>
            <CheckIcon data-icon="inline-start" />
            <Trans>Mark all as read</Trans>
          </Button>
        )
      }
    >
      <ErrorAlert error={!feed.data && feed.error} onRetry={() => void feed.refetch()} />
      <section className="overflow-hidden rounded-lg border">
        <header className="flex items-center gap-4 border-b bg-band px-4 py-2 text-sm">
          <Link to={at(filter, false)} className={cn(!unread ? "font-semibold" : "text-muted-foreground")}>
            <Trans>All</Trans>
          </Link>
          <Link to={at(filter, true)} className={cn(unread ? "font-semibold" : "text-muted-foreground")}>
            <Trans>Unread</Trans>
            {left > 0 && <span className="ms-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums">{left}</span>}
          </Link>
        </header>
        {feed.isPending ? (
          <RowSkeletons count={6} />
        ) : items.length === 0 ? (
          <EmptyPage
            icon={<BellIcon />}
            title={unread ? <Trans>Nothing unread</Trans> : <Trans>No notifications yet</Trans>}
            text={
              <Trans>
                When a conversation is assigned to you, someone mentions you or something needs you, it shows up here.
              </Trans>
            }
          />
        ) : (
          groups.map((g) => (
            <div key={g.label}>
              <h2 className="border-b bg-band px-4 py-1.5 text-xs font-semibold text-muted-foreground [&:not(:first-child)]:border-t">
                {g.label}
              </h2>
              <ul>
                {g.items.map((it) => (
                  <Row key={it.id} item={it} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
      {feed.hasNextPage && (
        <Button
          variant="outline"
          className="self-center"
          onClick={() => void feed.fetchNextPage()}
          disabled={feed.isFetchingNextPage}
        >
          <Trans>Show more</Trans>
        </Button>
      )}
    </Page>
  )
}
