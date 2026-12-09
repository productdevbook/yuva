import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { HistoryIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { FunnelDevices } from "@/features/analytics/FunnelDevices"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { todayIso, useView } from "@/features/analytics/state"
import { ApiError, type AnalyticsFunnelReport } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

export function FunnelProblem({ error, tooLong }: { error: unknown; tooLong: boolean }) {
  const { i18n } = useLingui()
  const { setRange } = useView()
  const code = error instanceof ApiError ? error.code : ""
  if (tooLong || code === "range_too_large")
    return (
      <Alert>
        <HistoryIcon />
        <AlertDescription>
          <Trans>
            A funnel follows each visit step by step, so it covers at most 90 days at once, or 31 days for a property
            with more than 10 million events a month. Pick a shorter range.
          </Trans>
        </AlertDescription>
        <AlertAction>
          <Button variant="outline" size="xs" onClick={() => setRange({ period: "30d" })}>
            <Trans>Show the last 30 days</Trans>
          </Button>
        </AlertAction>
      </Alert>
    )
  if (code !== "needs_raw_window") return <ErrorAlert error={error} />
  const from = ((error as ApiError).body as { raw_window_from?: string } | undefined)?.raw_window_from
  const day = from ? formatDate(`${from}T12:00:00Z`, i18n.locale) : ""
  return (
    <Alert>
      <HistoryIcon />
      <AlertDescription>
        {from ? (
          <Trans>
            A funnel needs each visit’s steps, which are kept since {day}. Earlier days only have totals, so they cannot
            show a funnel.
          </Trans>
        ) : (
          <Trans>A funnel needs each visit’s steps, which are no longer kept for this range.</Trans>
        )}
      </AlertDescription>
      {from && (
        <AlertAction>
          <Button variant="outline" size="xs" onClick={() => setRange({ from, to: todayIso() })}>
            <Trans>Show from {day}</Trans>
          </Button>
        </AlertAction>
      )}
    </Alert>
  )
}

function Change({ report }: { report: AnalyticsFunnelReport }) {
  const { i18n } = useLingui()
  const before = report.previous?.steps.at(-1)?.conversion_rate
  const now = report.steps.at(-1)?.conversion_rate
  if (before === undefined || now === undefined || !report.previous?.steps[0]?.visitors) return null
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 })
  const earlier = percent.format(before / 100)
  const diff = Math.round((now - before) * 10) / 10
  const Icon = diff > 0 ? TrendingUpIcon : TrendingDownIcon
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
      {diff !== 0 && (
        <span
          className={cn(
            "inline-flex items-center gap-1 text-xs font-medium tabular-nums",
            diff > 0 ? "text-good" : "text-late"
          )}
        >
          <Icon aria-hidden className="size-3.5" />
          <span className="sr-only">{diff > 0 ? "+" : "−"}</span>
          <Plural value={Math.abs(diff)} one="# point" other="# points" />
        </span>
      )}
      <Trans>previous period {earlier}</Trans>
    </span>
  )
}

export function FunnelReport({ report, consented }: { report: AnalyticsFunnelReport; consented: boolean }) {
  const { i18n } = useLingui()
  const n = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 })
  const pct = (v: number) => percent.format(v / 100)
  const overall = pct(report.steps.at(-1)?.conversion_rate ?? 0)
  const from = formatDate(`${report.from}T12:00:00Z`, i18n.locale)
  const to = formatDate(`${report.to}T12:00:00Z`, i18n.locale)
  if (!report.steps[0]?.visitors)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        <Trans>Nobody reached the first step in this range.</Trans>
      </p>
    )
  return (
    <div className="flex flex-col gap-5">
      <p className="flex flex-col gap-1">
        <span className="text-4xl font-medium tracking-tight tabular-nums">{overall}</span>
        <span className="text-sm text-muted-foreground">
          <Trans>
            of the visitors who reached the first step also reached the last, {from} – {to}
          </Trans>
        </span>
        <Change report={report} />
      </p>
      <ol className="flex flex-col gap-4 text-sm">
        {report.steps.map((s, i) => {
          const lost = n.format(s.dropoff)
          const lostPart = pct(100 - s.step_rate)
          const agreed = n.format(s.consented_visitors)
          return (
            <li key={s.goal_id} className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="me-auto font-medium">
                  {i + 1}. {s.name}
                </span>
                {i > 0 && s.dropoff > 0 && (
                  <span className="text-muted-foreground tabular-nums">
                    <Trans>
                      {lost} left ({lostPart})
                    </Trans>
                  </span>
                )}
                <span className="tabular-nums">
                  {n.format(s.visitors)} · {pct(s.conversion_rate)}
                </span>
              </span>
              <span aria-hidden className="h-3">
                <span
                  className="block h-full rounded-e-sm bg-chart-2"
                  style={{ width: `${Math.max(1, s.conversion_rate)}%` }}
                />
              </span>
              {consented && (
                <span className="text-xs text-muted-foreground">
                  <Trans>{agreed} consented, across visits and days</Trans>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <FunnelDevices report={report} />
    </div>
  )
}
