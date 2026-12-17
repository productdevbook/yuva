import { Trans, useLingui } from "@lingui/react/macro"
import {
  CheckCircleIcon,
  EyeIcon,
  GitMergeIcon,
  HistoryIcon,
  MailCheckIcon,
  MailWarningIcon,
  MailXIcon,
  MessageSquareIcon,
  StarIcon,
} from "lucide-react"
import { useMemo, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import {
  useContactTimeline,
  useListNames,
  type TimelineItem,
  type TimelineKind,
} from "@/features/contact/peopleQueries"
import { useConversations } from "@/features/inbox/queries"
import type { Contact } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

type Show = "all" | "conversations" | "visits" | "lists"

const KINDS: Record<Show, TimelineKind[]> = {
  all: [],
  conversations: ["conversation_started", "conversation_closed", "rated"],
  visits: ["visit"],
  lists: ["subscribed", "unsubscribed", "bounced"],
}

const ICONS: Record<TimelineKind, [React.ComponentType<{ className?: string }>, string]> = {
  conversation_started: [MessageSquareIcon, "text-primary bg-primary/10"],
  conversation_closed: [CheckCircleIcon, "text-good bg-good/10"],
  rated: [StarIcon, "text-warn bg-warn/10"],
  visit: [EyeIcon, "text-team bg-team/10"],
  subscribed: [MailCheckIcon, "text-good bg-good/10"],
  unsubscribed: [MailXIcon, "text-muted-foreground bg-muted"],
  bounced: [MailWarningIcon, "text-destructive bg-destructive/10"],
  merged: [GitMergeIcon, "text-muted-foreground bg-muted"],
}

function useSubjects(contactId: string) {
  const query = useConversations({ contact_id: contactId, status: undefined })
  return useMemo(
    () => new Map((query.data?.pages.flatMap((p) => p.items) ?? []).map((c) => [c.id, c.subject])),
    [query.data]
  )
}

function What({
  item,
  subjects,
  lists,
}: {
  item: TimelineItem
  subjects: Map<string, string | undefined>
  lists?: Map<string, string>
}) {
  const product = productOf(useProducts(), item.inbox_id ?? "")?.inbox.name ?? ""
  const subject = (item.conversation_id && subjects.get(item.conversation_id)) || ""
  const title = subject ? `“${subject}”` : ""
  const list = (item.list_id && lists?.get(item.list_id)) || ""
  const pages = item.pageviews ?? 0
  const email = item.email ?? ""
  const conversation = (text: React.ReactNode) =>
    item.conversation_id ? (
      <Link to={`/inbox/${item.conversation_id}`} className="hover:underline">
        {text}
      </Link>
    ) : (
      text
    )
  switch (item.kind) {
    case "conversation_started":
      return conversation(title ? <Trans>Wrote: {title}</Trans> : <Trans>Started a conversation</Trans>)
    case "conversation_closed":
      return conversation(title ? <Trans>{title} was closed</Trans> : <Trans>A conversation was closed</Trans>)
    case "rated":
      return conversation(
        item.rating === "good" ? <Trans>Rated the conversation good</Trans> : <Trans>Rated the conversation bad</Trans>
      )
    case "visit":
      return product ? (
        <Trans>
          Visited {product} · {pages} pages
        </Trans>
      ) : (
        <Trans>Visited your site · {pages} pages</Trans>
      )
    case "subscribed":
      return list ? <Trans>Subscribed to {list}</Trans> : <Trans>Subscribed to a list</Trans>
    case "unsubscribed":
      return list ? <Trans>Left {list}</Trans> : <Trans>Left a list</Trans>
    case "bounced":
      return item.reason === "complaint" ? (
        <Trans>Marked mail to {email} as spam</Trans>
      ) : (
        <Trans>Mail to {email} bounced</Trans>
      )
    case "merged":
      return <Trans>Another entry was merged into this person</Trans>
  }
}

export function PersonActivity({ contact }: { contact: Contact }) {
  const { t, i18n } = useLingui()
  const [show, setShow] = useState<Show>("all")
  const query = useContactTimeline(contact.id, KINDS[show])
  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  const subjects = useSubjects(contact.id)
  const lists = useListNames(items.some((i) => i.list_id)).data
  const time = new Intl.DateTimeFormat(i18n.locale, { hour: "2-digit", minute: "2-digit" })
  const days = items.map((item) => formatDate(item.at, i18n.locale))
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-medium">
          <Trans>Activity</Trans>
        </h2>
        <div className="ms-auto">
          <Choices
            size="sm"
            label={t`Activity`}
            value={show}
            onChange={setShow}
            options={[
              ["all", t`All`],
              ["conversations", t`Conversations`],
              ["visits", t`Visits`],
              ["lists", t`Mail and lists`],
            ]}
          />
        </div>
      </div>
      {query.error && !query.data ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <RowSkeletons count={4} />
      ) : items.length === 0 ? (
        <p className="py-8 text-sm text-muted-foreground">
          <Trans>Nothing here yet.</Trans>
        </p>
      ) : (
        <ol className="relative flex flex-col text-sm before:absolute before:inset-y-2 before:start-3.5 before:w-px before:bg-border">
          {items.map((item, n) => {
            const heading = days[n] !== days[n - 1] ? days[n] : ""
            const [Icon, tone] = ICONS[item.kind]
            return (
              <li key={`${item.kind}:${item.id}`} className="relative flex flex-col">
                {heading && <h3 className="ms-10 pt-3 pb-1 text-xs font-medium text-muted-foreground">{heading}</h3>}
                <span className="flex items-start gap-3 py-1.5">
                  <span className={cn("relative grid size-7 shrink-0 place-items-center rounded-full", tone)}>
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 pt-1 wrap-anywhere" dir="auto">
                    <What item={item} subjects={subjects} lists={lists} />
                    <time dateTime={item.at} className="ms-2 text-xs text-muted-foreground tabular-nums">
                      {time.format(new Date(item.at))}
                    </time>
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {query.hasNextPage && (
        <Button
          variant="ghost"
          className="mx-auto"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          <HistoryIcon data-icon="inline-start" />
          <Trans>Earlier activity</Trans>
        </Button>
      )}
    </section>
  )
}
