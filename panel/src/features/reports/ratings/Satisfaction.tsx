import { Trans, useLingui } from "@lingui/react/macro"
import { ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Card } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { Delta } from "@/features/reports/Delta"
import { ratingShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { Comments } from "@/features/reports/ratings/Comments"
import { RatingsDaily } from "@/features/reports/ratings/RatingsDaily"
import { RatingsTable } from "@/features/reports/ratings/RatingsTable"
import { Split } from "@/features/reports/Split"
import { DataNote } from "@/features/reports/SupportSummary"
import { GoalNote } from "@/features/reports/targets/GoalNote"

export function Satisfaction({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const report = useReport(period.query, period.valid)
  const before = useReport(period.previous, period.valid)
  if (report.error && !report.data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  if (!report.data) return <Skeleton className="h-64 w-full" />
  const totals = report.data.totals
  const share = ratingShare(totals)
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
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const { good, bad } = totals.ratings ?? { good: 0, bad: 0 }
  const earlier = ratingShare(before.data?.totals)
  const closed = totals.closed ?? 0
  const rated = number.format(good + bad)
  const goodPart = percent.format(good / (good + bad))
  const badN = number.format(bad)
  const ratedPart = closed > 0 ? percent.format(Math.min(1, (good + bad) / closed)) : ""
  const closedN = number.format(closed)
  return (
    <>
      <Card
        footer={
          <span>
            <DataNote built={report.data.built_until} open={period.range.to >= period.today} />{" "}
            <Trans>The share is good ratings out of all ratings.</Trans>
          </span>
        }
      >
        <div className="flex flex-col gap-4 p-4 sm:px-[18px]">
          <div className="grid items-center gap-x-10 gap-y-3 md:grid-cols-[auto_1fr]">
            <div className="flex flex-col gap-1">
              <span className="text-[13px] text-muted-foreground">
                <Trans>Satisfied</Trans>
              </span>
              <span className="text-5xl leading-tight font-medium tracking-tight tabular-nums">
                {percent.format(share)}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
                <Delta now={share} before={earlier} points />
                {earlier !== undefined && <Trans>previous period {percent.format(earlier)}</Trans>}
              </span>
            </div>
            <p className="max-w-lg text-[15px]">
              <Trans>
                Of <b className="font-medium">{rated}</b> ratings <b className="font-medium">{goodPart}</b> were good
                and <b className="font-medium">{badN}</b> bad.
              </Trans>{" "}
              {ratedPart && (
                <Trans>
                  {ratedPart} of the {closedN} finished conversations were rated.
                </Trans>
              )}
            </p>
          </div>
          <Split
            label={t`Good and bad ratings`}
            parts={[
              {
                key: "good",
                value: good,
                color: "bg-good",
                icon: <ThumbsUpIcon className="text-good" />,
                text: t`Good`,
                shown: number.format(good),
              },
              {
                key: "bad",
                value: bad,
                color: "bg-late",
                icon: <ThumbsDownIcon className="text-late" />,
                text: t`Bad`,
                shown: badN,
              },
            ]}
            after={<GoalNote targets={report.data.targets} metric="good_rating_share" actual={share} />}
          />
        </div>
      </Card>
      <RatingsDaily period={period} />
      <RatingsTable period={period} />
      <Comments period={period} />
    </>
  )
}
