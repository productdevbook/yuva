import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ArrowRightIcon, ClockIcon, ThumbsDownIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Card } from "@/features/reports/Card"
import { ratingShare } from "@/features/reports/figures"
import { missed, type ReportTarget } from "@/features/reports/targets/targets"
import type { FigureRow } from "@/features/reports/team/columns"
import { formatSpan } from "@/lib/format"

function Note({
  icon,
  title,
  text,
  action,
}: {
  icon: React.ReactNode
  title: React.ReactNode
  text: string
  action?: React.ReactNode
}) {
  return (
    <li className="flex gap-3 border-t px-4 py-3 first:border-t-0 sm:px-[18px] [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
      {icon}
      <span className="flex min-w-0 flex-col gap-0.5 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-[13px] text-muted-foreground">{text}</span>
        {action}
      </span>
    </li>
  )
}

export function TeamNotes({ rows, targets }: { rows: FigureRow[]; targets?: ReportTarget[] }) {
  const { i18n } = useLingui()
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const slow = rows
    .filter((r) => missed(targets, "first_reply_median", r.v))
    .toSorted((a, b) => (b.v.first_reply_median_seconds ?? 0) - (a.v.first_reply_median_seconds ?? 0))
  const unhappy = rows
    .filter((r) => missed(targets, "good_rating_share", r.v))
    .toSorted((a, b) => (ratingShare(a.v) ?? 0) - (ratingShare(b.v) ?? 0))
  if (slow.length === 0 && unhappy.length === 0) return null
  const slowText = slow.map((r) => `${r.name} ${formatSpan(r.v.first_reply_median_seconds!, i18n.locale)}`).join(", ")
  const unhappyText = unhappy.map((r) => `${r.name} ${percent.format(ratingShare(r.v)!)}`).join(", ")
  return (
    <Card title={<Trans>In this period</Trans>}>
      <ul className="flex flex-col">
        {slow.length > 0 && (
          <Note
            icon={<ClockIcon />}
            title={
              <Plural
                value={slow.length}
                one="# member was over the first reply target"
                other="# members were over the first reply target"
              />
            }
            text={slowText}
          />
        )}
        {unhappy.length > 0 && (
          <Note
            icon={<ThumbsDownIcon />}
            title={
              <Plural
                value={unhappy.length}
                one="Satisfaction under target for # member"
                other="Satisfaction under target for # members"
              />
            }
            text={unhappyText}
            action={
              <LinkButton variant="link" size="sm" className="self-start px-0 text-primary" to="/reports/ratings">
                <Trans>Bad ratings</Trans>
                <ArrowRightIcon data-icon="inline-end" />
              </LinkButton>
            }
          />
        )}
      </ul>
    </Card>
  )
}
