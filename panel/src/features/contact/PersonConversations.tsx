import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import { Wait } from "@/components/Wait"
import { useContactSummary } from "@/features/contact/queries"
import { currentRating, RatingMark } from "@/features/conversation/rating"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useConversations } from "@/features/inbox/queries"
import type { Contact, ConversationListItem } from "@/lib/api"
import { useEnumText, usePreviewText } from "@/lib/enums"
import { formatDateTime, formatShort, formatSpan } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useChannelMap } from "@/lib/workspace"

type Show = "all" | "open" | "done"

function ConversationItem({ c }: { c: ConversationListItem }) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const preview = usePreviewText()
  const inbox = productOf(useProducts(), c.inbox_id)?.inbox
  const channel = useChannelMap().get(c.channel_id ?? "")
  const rating = currentRating(c)
  const last = c.last_message ? preview(c.last_message) : ""
  return (
    <li className="border-b last:border-b-0">
      <Link
        to={`/inbox/${c.id}`}
        className="-mx-2 flex gap-3 rounded-lg px-2 py-3 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ProductMark inbox={inbox} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 truncate font-medium" dir="auto">
              {c.subject || last || <Trans>No subject</Trans>}
            </span>
            <span className="ms-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
              {rating && <RatingMark rating={rating.rating} comment={rating.comment} />}
              {c.status === "open" && c.waiting_since ? (
                <Wait since={c.waiting_since} />
              ) : (
                <time dateTime={c.last_activity_at} title={formatDateTime(c.last_activity_at, i18n.locale)}>
                  {formatShort(c.last_activity_at, i18n.locale)}
                </time>
              )}
            </span>
          </span>
          {c.subject && last && (
            <span className="truncate text-muted-foreground" dir="auto">
              {last}
            </span>
          )}
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {c.status !== "closed" && <Badge variant="outline">{text.statusOf(c.status, c.kind)}</Badge>}
            {channel && text.channel[channel.kind]}
          </span>
        </span>
      </Link>
    </li>
  )
}

export function PersonConversations({ contact, limit, more }: { contact: Contact; limit?: number; more?: string }) {
  const { t, i18n } = useLingui()
  const [show, setShow] = useState<Show>("all")
  const query = useConversations({
    contact_id: contact.id,
    status: show === "all" ? undefined : [show === "open" ? "open" : "closed"],
  })
  const summary = useContactSummary(contact.id).data
  const all = query.data?.pages.flatMap((p) => p.items) ?? []
  const items = limit ? all.slice(0, limit) : all
  const hidden = (show === "all" ? (contact.activity?.conversations ?? all.length) : all.length) - items.length
  const good = summary?.ratings.good ?? 0
  const rated = good + (summary?.ratings.bad ?? 0)
  const reply =
    summary?.median_first_reply_seconds === undefined ? "" : formatSpan(summary.median_first_reply_seconds, i18n.locale)
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card px-4 pt-2.5 pb-2">
      <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-base font-semibold">
          <Trans>Conversations</Trans>
          <span className="ms-2 text-muted-foreground tabular-nums">{contact.activity?.conversations}</span>
        </h2>
        <div className="ms-auto">
          <Choices
            size="sm"
            label={t`Conversations`}
            value={show}
            onChange={setShow}
            options={[
              ["all", t`All`],
              ["open", t`Open`],
              ["done", t`Done`],
            ]}
          />
        </div>
      </div>
      {(reply || rated > 0) && (
        <p className="text-sm text-muted-foreground">
          {reply && <Trans>First reply after {reply}.</Trans>}{" "}
          {rated > 0 && (
            <Trans>
              Rated good {good} of <Plural value={rated} one="# time" other="# times" />.
            </Trans>
          )}
        </p>
      )}
      {query.error && !query.data ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <RowSkeletons count={4} />
      ) : items.length === 0 ? (
        <p className="py-8 text-sm text-muted-foreground">
          <Trans>No conversations here.</Trans>
        </p>
      ) : (
        <ul className="text-sm">
          {items.map((c) => (
            <ConversationItem key={c.id} c={c} />
          ))}
        </ul>
      )}
      {limit && more ? (
        hidden > 0 && (
          <LinkButton variant="ghost" className="mx-auto" to={more}>
            <Plural value={hidden} one="# more conversation" other="# more conversations" />
          </LinkButton>
        )
      ) : (
        <MoreButton query={query} />
      )}
    </section>
  )
}
