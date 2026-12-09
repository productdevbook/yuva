import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, XIcon } from "lucide-react"

import { DataTable } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, Flush } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { Delta } from "@/features/reports/Delta"
import { slaCounts, slaShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { Split } from "@/features/reports/Split"
import { SlaConversations } from "@/features/reports/sla/SlaConversations"
import { SlaDaily } from "@/features/reports/sla/SlaDaily"
import { SlaWhere } from "@/features/reports/sla/SlaWhere"
import { DataNote } from "@/features/reports/SupportSummary"
import { GoalNote } from "@/features/reports/targets/GoalNote"
import type { ReportTarget } from "@/features/reports/targets/targets"
import type { ReportValues } from "@/lib/api"

type ReportSlaTarget = NonNullable<ReportValues["sla"]>["first_reply"]

const TARGETS = ["first_reply", "next_reply", "resolution"] as const

function share(x: ReportSlaTarget | undefined) {
  return x && x.met + x.breached > 0 ? x.met / (x.met + x.breached) : undefined
}

function Targets({
  now,
  before,
  built,
  open,
  targets,
}: {
  now: ReportValues
  before?: ReportValues
  built?: string
  open: boolean
  targets?: ReportTarget[]
}) {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const { met, breached } = slaCounts(now)
  const rate = slaShare(now)
  const earlier = slaShare(before)
  const names = { first_reply: t`First reply`, next_reply: t`Next reply`, resolution: t`Resolution` }
  const metText = number.format(met)
  const breachedText = number.format(breached)
  return (
    <Card footer={<DataNote built={built} open={open} />}>
      <div className="flex flex-col gap-4 p-4 sm:px-[18px]">
        <div className="grid items-center gap-x-10 gap-y-3 md:grid-cols-[auto_1fr]">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-muted-foreground">
              <Trans>Targets met on time</Trans>
            </span>
            <span className="text-5xl leading-tight font-medium tracking-tight tabular-nums">
              {rate === undefined ? "—" : percent.format(rate)}
            </span>
            <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
              <Delta now={rate} before={earlier} points />
              {earlier !== undefined && <Trans>previous period {percent.format(earlier)}</Trans>}
            </span>
          </div>
          <p className="max-w-md text-[15px]">
            <Trans>
              <b className="font-medium">{metText}</b> targets were met on time and{" "}
              <b className="font-medium">{breachedText}</b> were breached. First reply, next reply and resolution
              targets count together.
            </Trans>
          </p>
        </div>
        <Split
          label={t`Met and breached`}
          parts={[
            {
              key: "met",
              value: met,
              color: "bg-good",
              icon: <CheckIcon className="text-good" />,
              text: t`Met`,
              shown: metText,
            },
            {
              key: "breached",
              value: breached,
              color: "bg-late",
              icon: <XIcon className="text-late" />,
              text: t`Breached`,
              shown: breachedText,
            },
          ]}
          after={<GoalNote targets={targets} metric="sla_met_share" actual={rate} />}
        />
      </div>
      <Flush>
        <DataTable
          label={t`Targets`}
          rows={TARGETS.filter((k) => now.sla && now.sla[k].met + now.sla[k].breached > 0)}
          rowKey={(k) => k}
          columns={[
            { key: "target", head: t`Target`, text: true, cell: (k) => names[k] },
            { key: "met", head: t`Met`, cell: (k) => number.format(now.sla![k].met) },
            { key: "breached", head: t`Breached`, cell: (k) => number.format(now.sla![k].breached) },
            {
              key: "share",
              head: t`Met share`,
              cell: (k) => (
                <span className="inline-flex items-baseline gap-2">
                  {percent.format(share(now.sla![k]) ?? 0)}
                  <span className="w-16 text-start">
                    <Delta now={share(now.sla![k])} before={share(before?.sla?.[k])} points />
                  </span>
                </span>
              ),
            },
            {
              key: "before",
              head: t`Previous period`,
              from: "sm",
              cell: (k) => {
                const old = share(before?.sla?.[k])
                return old === undefined ? "—" : percent.format(old)
              },
            },
          ]}
        />
      </Flush>
    </Card>
  )
}

export function SlaReport({ period }: { period: ReportPeriod }) {
  const report = useReport(period.query, period.valid)
  const before = useReport(period.previous, period.valid)
  const data = report.data
  if (report.error && !data) return <ListError error={report.error} onRetry={() => void report.refetch()} />
  if (!data) return <Skeleton className="h-64 w-full" />
  const { met, breached } = slaCounts(data.totals)
  if (met + breached === 0)
    return (
      <EmptyPage
        title={<Trans>No response time targets in this period</Trans>}
        text={<Trans>Targets come from the SLA policies in settings. Try a longer period or other filters.</Trans>}
      />
    )
  return (
    <>
      <Targets
        now={data.totals}
        before={before.data?.totals}
        built={data.built_until}
        open={period.range.to >= period.today}
        targets={data.targets}
      />
      <SlaDaily period={period} />
      <SlaWhere period={period} />
      <SlaConversations period={period} />
    </>
  )
}
