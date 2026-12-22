import { Trans, useLingui } from "@lingui/react/macro"
import { SparklesIcon } from "lucide-react"

import { DataTable } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { Skeleton } from "@/components/ui/skeleton"
import { didNothing, downloadAiReport, useAiReport } from "@/features/reports/ai/data"
import { Cost } from "@/features/reports/ai/Cost"
import { Unanswered } from "@/features/reports/ai/Unanswered"
import { Card, Flush } from "@/features/reports/Card"
import { share } from "@/features/reports/data"
import { Download } from "@/features/reports/Download"
import type { ReportPeriod } from "@/features/reports/period"
import { useReasonText } from "@/features/settings/ai/reasons"
import type { AiReport as Report } from "@/lib/api"
import { useProduct } from "@/lib/products"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

function Figures({ report, period, stale }: { report: Report; period: ReportPeriod; stale: boolean }) {
  const { t, i18n } = useLingui()
  const inboxes = useInboxes().data ?? []
  const number = new Intl.NumberFormat(i18n.locale)
  const { drafts } = report
  const figures: [string, number][] = [
    [t`Closed without a person`, report.closed_without_person],
    [t`Handed over to the team`, report.handed_over],
    [t`Drafts sent unchanged`, drafts.sent_unchanged],
    [t`Drafts sent with edits`, drafts.sent_edited],
    [t`Drafts discarded`, drafts.discarded],
    [t`Marked as wrong`, report.marked_wrong],
  ]
  return (
    <Card
      footer={
        <>
          <span className="min-w-0 flex-1 basis-60">
            <Trans>
              Closed without a person: no member replied, and it was not reopened for 72 hours. This does not say that
              the customer was helped. The last 72 hours are not counted yet.
            </Trans>
          </span>
          <Download
            query={period.query}
            disabled={!period.valid || stale}
            download={() => downloadAiReport(report, (id) => inboxes.find((i) => i.id === id)?.name ?? "")}
          />
        </>
      }
    >
      <div className="grid gap-x-10 gap-y-5 p-4 sm:px-[18px] lg:grid-cols-[minmax(0,13rem)_1fr]">
        <div className="flex flex-col justify-center gap-1">
          <span className="text-[13px] text-muted-foreground">
            <Trans>Conversations the AI agent answered</Trans>
          </span>
          <span className="text-5xl leading-tight font-medium tracking-tight tabular-nums">
            {number.format(report.conversations_answered)}
          </span>
        </div>
        <dl className="grid content-center gap-x-10 sm:grid-cols-2">
          {figures.map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline gap-3 border-b py-2 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
            >
              <dt className="min-w-0 flex-1 text-sm">{label}</dt>
              <dd className="font-medium tabular-nums">{number.format(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  )
}

function Reasons({ report }: { report: Report }) {
  const { t, i18n } = useLingui()
  const reasonText = useReasonText()
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Card title={<Trans>Handover reason</Trans>}>
      <Flush>
        <DataTable
          label={t`Handover reason`}
          rows={report.handover_reasons}
          rowKey={(r) => r.reason}
          empty={<Trans>Nothing was measured in this period.</Trans>}
          columns={[
            {
              key: "reason",
              head: t`Reason`,
              text: true,
              cell: (r) => <span className="whitespace-normal">{reasonText(r.reason)}</span>,
            },
            { key: "count", head: t`Count`, cell: (r) => number.format(r.count) },
          ]}
        />
      </Flush>
    </Card>
  )
}

function Ratings({ report: { ratings } }: { report: Report }) {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const rows = [
    { key: "ai", name: t`AI agent`, ...ratings.ai },
    { key: "team", name: t`Team`, ...ratings.team },
  ]
  return (
    <Card
      title={<Trans>Ratings</Trans>}
      footer={<Trans>A rating counts for the team when a member had replied, else for the agent.</Trans>}
    >
      <Flush>
        <DataTable
          label={t`Ratings`}
          rows={rows.some((r) => r.good + r.bad > 0) ? rows : []}
          rowKey={(r) => r.key}
          empty={<Trans>Nobody rated a conversation in this period.</Trans>}
          columns={[
            { key: "name", head: t`Name`, text: true, cell: (r) => <span className="font-medium">{r.name}</span> },
            {
              key: "share",
              head: t`Satisfied`,
              cell: (r) => {
                const satisfied = share(r.good, r.bad)
                return satisfied === undefined ? "—" : percent.format(satisfied)
              },
            },
            { key: "good", head: t`Good`, cell: (r) => number.format(r.good) },
            { key: "bad", head: t`Bad`, cell: (r) => number.format(r.bad) },
          ]}
        />
      </Flush>
    </Card>
  )
}

export function AiReport({ period }: { period: ReportPeriod }) {
  const { canManage } = useSession()
  const { product } = useProduct()
  const mail = !!product && !isSupport(product.inbox)
  const report = useAiReport(period, !mail)
  if (mail)
    return <EmptyPage icon={<SparklesIcon />} title={<Trans>The AI agent works only in support inboxes</Trans>} />
  const { data, error } = report
  if (error && !data) return <ListError error={error} onRetry={() => void report.refetch()} />
  if (!data) return <Skeleton className="h-64 w-full" />
  if (didNothing(data))
    return (
      <>
        <EmptyPage
          icon={<SparklesIcon />}
          title={<Trans>The AI agent did nothing in this period</Trans>}
          action={
            canManage && (
              <LinkButton variant="outline" to="/settings/ai">
                <Trans>Settings</Trans>
              </LinkButton>
            )
          }
        />
        <Unanswered period={period} quiet />
      </>
    )
  return (
    <>
      <Figures report={data} period={period} stale={report.isPlaceholderData} />
      <Unanswered period={period} />
      <Reasons report={data} />
      <Ratings report={data} />
      {data.cost && <Cost report={data} cost={data.cost} />}
    </>
  )
}
