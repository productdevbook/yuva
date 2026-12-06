import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { Change } from "@/components/Change"
import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { addDays, ratedSince, useRecentConversations, useReport } from "@/features/reports/data"
import { moved, ratingShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import type { ConversationListItem } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { memberName, useInboxes, useMemberMap } from "@/lib/workspace"

const SHOWN = 20

function Comment({ c }: { c: ConversationListItem }) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const inboxes = useInboxes().data ?? []
  const by = c.assignee_id ? members.get(c.assignee_id) : undefined
  const name = by ? memberName(by) : ""
  const who = c.contact.name || c.contact.email || t`Visitor`
  const product = inboxes.find((i) => i.id === c.inbox_id)?.name
  if (!c.rating) return null
  return (
    <li className="flex items-start gap-3 border-b py-3 last:border-b-0">
      {c.rating.rating === "good" ? (
        <ThumbsUpIcon className="mt-0.5 size-4 shrink-0 text-good" aria-label={t`Good`} />
      ) : (
        <ThumbsDownIcon className="mt-0.5 size-4 shrink-0 text-late" aria-label={t`Bad`} />
      )}
      <Link to={`/inbox/${c.id}`} className="flex min-w-0 flex-1 flex-col gap-0.5 hover:underline">
        <span className="break-words" dir="auto">
          {c.rating.comment}
        </span>
        <span className="text-muted-foreground">
          {name ? (
            <Trans>
              {who} · answered by {name}
            </Trans>
          ) : (
            who
          )}
          {product && ` · ${product}`} · {formatShort(c.rating.rated_at, i18n.locale)}
        </span>
      </Link>
    </li>
  )
}

function Comments({ period }: { period: ReportPeriod }) {
  const { t } = useLingui()
  const [only, setOnly] = useState<"all" | "bad" | "good">("all")
  const { range, product } = period
  const since = new Date(`${range.from}T00:00:00`).toISOString()
  const until = new Date(`${addDays(range.to, 1)}T00:00:00`).toISOString()
  const recent = useRecentConversations(since, product)
  const written = ratedSince(recent.data?.items ?? [], since).filter(
    (c) => c.rating?.comment && c.rating.rated_at < until
  )
  const shown = written.filter((c) => only === "all" || c.rating?.rating === only)
  return (
    <section className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-base font-semibold">
          <Trans>What people wrote</Trans>
        </h2>
        {written.length > 0 && (
          <Choices
            size="sm"
            label={t`Show`}
            value={only}
            onChange={setOnly}
            options={[
              ["all", t`All`],
              ["bad", t`Bad only`],
              ["good", t`Good only`],
            ]}
          />
        )}
      </div>
      {recent.isPending ? (
        <RowSkeletons count={3} />
      ) : shown.length > 0 ? (
        <ul>
          {shown.slice(0, SHOWN).map((c) => (
            <Comment key={c.id} c={c} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">
          <Trans>Nobody left a comment with a rating in this period.</Trans>
        </p>
      )}
    </section>
  )
}

export function Ratings({ period }: { period: ReportPeriod }) {
  const { i18n } = useLingui()
  const report = useReport(period.query, period.valid)
  const before = useReport(period.previous, period.valid)
  if (report.error && !report.data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  if (!report.data) return <Skeleton className="h-64 w-full" />
  const totals = report.data.totals
  const share = ratingShare(totals)
  const { good, bad } = totals.ratings ?? { good: 0, bad: 0 }
  const rated = good + bad
  if (share === undefined)
    return (
      <EmptyPage
        icon={<ThumbsUpIcon />}
        title={<Trans>No ratings in this period</Trans>}
        text={<Trans>People rate a conversation with a thumb when it is closed. Try a longer period.</Trans>}
        action={
          (period.preset === "today" || period.preset === "7d") && (
            <Button variant="outline" onClick={() => period.setPreset("30d")}>
              <Trans>Show the last 30 days</Trans>
            </Button>
          )
        }
      />
    )
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <section className="flex flex-col gap-2 text-sm">
        <span className="text-muted-foreground">
          <Trans>Satisfied</Trans>
        </span>
        <span className="flex items-baseline gap-3">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">
            {new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 }).format(share)}
          </span>
          <Change value={Math.round((moved(share, ratingShare(before.data?.totals), true) ?? 0) * 100) / 100} />
        </span>
        <span className="flex items-center gap-4 text-muted-foreground">
          <Plural value={rated} one="# rating" other="# ratings" />
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <ThumbsUpIcon aria-hidden className="size-4 text-good" />
            {number.format(good)}
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <ThumbsDownIcon aria-hidden className="size-4 text-late" />
            {number.format(bad)}
          </span>
        </span>
      </section>
      <Comments period={period} />
    </div>
  )
}
