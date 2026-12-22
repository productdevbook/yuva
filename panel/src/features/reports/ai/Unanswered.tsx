import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"
import { ArrowRightIcon, ChevronDownIcon } from "lucide-react"
import { useState } from "react"

import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { MenuButton } from "@/components/MenuButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useMessages } from "@/features/conversation/queries"
import { inboxHref } from "@/features/inbox/address"
import { useConversations } from "@/features/inbox/queries"
import { useHelpCenterOf } from "@/features/product/queries"
import { askedIn } from "@/features/reports/ai/data"
import { articleLink, newTextLink } from "@/features/reports/ai/links"
import { Card } from "@/features/reports/Card"
import type { ReportPeriod } from "@/features/reports/period"
import type { ConversationListItem } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const SHOWN = 7

type Asked = { c: ConversationListItem; titleId: string; question: string; loading: boolean }

function WriteAnswer({ c, titleId, question, loading }: Asked) {
  const { canManage } = useSession()
  const center = useHelpCenterOf(c.inbox_id).data
  const article = center && articleLink(center.id, question)
  const text = canManage && newTextLink(c.inbox_id, question)
  if (!article && !text) return null
  return (
    <MenuButton
      align="end"
      button={
        <Button variant="outline" size="sm" className="max-sm:h-10" disabled={loading} aria-describedby={titleId}>
          <Trans>Write the missing answer</Trans>
          <ChevronDownIcon data-icon="inline-end" />
        </Button>
      }
    >
      {article && (
        <DropdownMenuItem render={<Link to={article} />}>
          <Trans>Article</Trans>
        </DropdownMenuItem>
      )}
      {text && (
        <DropdownMenuItem render={<Link to={text} />}>
          <Trans>Text</Trans>
        </DropdownMenuItem>
      )}
    </MenuButton>
  )
}

function Row({ c, reads }: { c: ConversationListItem; reads: boolean }) {
  const { t, i18n } = useLingui()
  const inbox = useInboxes().data?.find((i) => i.id === c.inbox_id)?.name
  const titleId = `unanswered-${c.id}`
  const asks = reads && !c.subject.trim()
  const messages = useMessages(asks ? c.id : undefined)
  const loading = asks && messages.isPending
  const question = askedIn(c, messages.data?.pages.flatMap((p) => p.items) ?? [])
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2.5 sm:px-[18px]">
      <Link
        to={`/inbox/${c.id}`}
        className="flex min-w-0 flex-1 basis-56 flex-col rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span id={titleId} className="truncate font-medium" dir="auto">
          {loading ? <Skeleton className="my-0.5 h-4 w-64 max-w-full" /> : question || t`No subject`}
        </span>
        <span className="truncate text-[13px] text-muted-foreground">
          {[c.contact.name || c.contact.email, inbox, c.ai && formatShort(c.ai.since, i18n.locale)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </Link>
      <WriteAnswer c={c} titleId={titleId} question={question} loading={loading} />
    </li>
  )
}

function Questions({ label, items }: { label: string; items: ConversationListItem[] }) {
  const centers = useHelpCenterOf("")
  return (
    <>
      {centers.data === undefined && <ListError error={centers.error} onRetry={() => void centers.refetch()} />}
      <ul aria-label={label}>
        {items.map((c, i) => (
          <Row key={c.id} c={c} reads={i < SHOWN} />
        ))}
      </ul>
    </>
  )
}

export function Unanswered({ period: { product }, quiet }: { period: ReportPeriod; quiet?: boolean }) {
  const { t, i18n } = useLingui()
  const list = useConversations({
    ai_reason: ["not_in_sources"],
    ...(product ? { product_inbox_id: product } : {}),
  })
  const [all, setAll] = useState(false)
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const number = new Intl.NumberFormat(i18n.locale)
  const label = t`Questions without an answer`
  const more = list.hasNextPage && (all || items.length <= SHOWN)
  if (quiet && list.data && items.length === 0 && !more) return null
  return (
    <Card
      title={label}
      note={list.data && `${number.format(items.length)}${list.hasNextPage ? "+" : ""}`}
      text={
        <Trans>Nothing the agent knows answers these. They are still with the team now, whatever the period.</Trans>
      }
      actions={
        <LinkButton
          variant="link"
          size="sm"
          className="text-primary"
          to={inboxHref("", { view: "all", ai_reason: "not_in_sources", product })}
        >
          <Trans>Open in the inbox</Trans>
          <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
        </LinkButton>
      }
      footer={
        (items.length > SHOWN || more) && (
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {more && (
              <Button
                variant="outline"
                size="sm"
                className="bg-background"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                <Trans>Load more</Trans>
              </Button>
            )}
            {items.length > SHOWN && (
              <Button variant="outline" size="sm" className="bg-background" onClick={() => setAll(!all)}>
                {all ? <Trans>Show fewer</Trans> : <Trans>Show all</Trans>}
              </Button>
            )}
          </div>
        )
      }
    >
      {list.error && !list.data ? (
        <ListError error={list.error} onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <div className="px-4 pb-4">
          <RowSkeletons count={3} />
        </div>
      ) : items.length === 0 ? (
        <p className="border-t px-4 py-8 text-center text-sm text-muted-foreground">
          <Trans>No conversations here.</Trans>
        </p>
      ) : (
        <Questions label={label} items={all ? items : items.slice(0, SHOWN)} />
      )}
      {list.isFetchNextPageError && <ListError error={list.error} onRetry={() => void list.fetchNextPage()} />}
    </Card>
  )
}
