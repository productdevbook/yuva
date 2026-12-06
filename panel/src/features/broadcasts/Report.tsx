import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ChartBlock } from "@/components/ChartBlock"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Stats, type Stat } from "@/components/Stats"
import { useLanguageReport } from "@/features/broadcasts/languageReport"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { ByLanguage, CampaignVisits, Links, Replies } from "@/features/broadcasts/ReportParts"
import type { Broadcast, BroadcastReport } from "@/lib/api"
import { useLanguageName } from "@/lib/format"

type Metric = "sent" | "replied" | "clicked" | "unsubscribed" | "bounced"

const ALL = "all"
const HOURLY_MS = 72 * 3_600_000

function useTimes(b: Broadcast) {
  const { i18n } = useLingui()
  const start = b.started_at ? Date.parse(b.started_at) : 0
  const hour = new Intl.DateTimeFormat(i18n.locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", timeZone: "UTC" })
  return (at: string) => {
    const hourly = start > 0 && Date.parse(at) < start + HOURLY_MS
    return (hourly ? hour : day).format(new Date(at))
  }
}

function useFigures(b: Broadcast, report: BroadcastReport | undefined, picked: Metric, onPick: (m: Metric) => void) {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const c = report?.counts
  const r = report?.rates
  const rate = (value?: number, limit = Infinity) =>
    value && c?.sent ? (
      <span key="rate" className={value >= limit ? "text-late" : undefined}>
        {percent(value)}
      </span>
    ) : undefined
  const metric = (key: Metric, label: string, note?: React.ReactNode, help?: string): Stat => ({
    key,
    label,
    help,
    value: num(c?.[key] ?? 0),
    note,
    onPick: () => onPick(key),
    picked: picked === key,
  })
  const stats = [
    metric("sent", t`Sent`),
    metric("replied", t`Replied`, rate(r?.replied)),
    ...(b.click_tracking
      ? [metric("clicked", t`Clicked`, rate(r?.clicked), t`Yuva counts clicks and replies. It does not track opens.`)]
      : []),
    metric("unsubscribed", t`Unsubscribed`, rate(r?.unsubscribed)),
    metric("bounced", t`Bounced`, rate(r?.bounced, 0.05)),
    { key: "complained", label: t`Reported as spam`, value: num(c?.complained ?? 0), note: rate(r?.complained, 0.003) },
  ]
  return stats
}

function Rest({ report }: { report: BroadcastReport }) {
  const { t } = useLingui()
  const num = useNumber()
  const c = report.counts
  const skipped = Object.values(c.skipped).reduce((n, v) => n + (v ?? 0), 0)
  const failed = num(c.failed)
  const left = num(skipped)
  return (
    <p className="text-sm text-muted-foreground">
      {[
        plural(c.recipients, { one: "# recipient", other: "# recipients" }),
        c.failed > 0 && t`${failed} refused by the mail server`,
        skipped > 0 && t`${left} skipped`,
        c.auto_replied > 0 &&
          plural(c.auto_replied, {
            one: "# automatic reply, only counted",
            other: "# automatic replies, only counted",
          }),
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  )
}

export function Report({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const num = useNumber()
  const language = useLanguageName()
  const times = useTimes(b)
  const { whole, report, tags, locale, setLocale } = useLanguageReport(b)
  const [picked, setPicked] = useState<Metric>("sent")
  const stats = useFigures(b, report.data, picked, setPicked)
  const name = String(stats.find((s) => s.key === picked)?.label ?? "")
  if (report.error && !report.data) return <ErrorAlert error={report.error} onRetry={() => void report.refetch()} />
  return (
    <>
      {tags.length > 0 && (
        <div className="w-52">
          <PickSelect
            label={t`Language`}
            value={locale || ALL}
            options={[[ALL, t`All languages`], ...tags.map((tag): [string, string] => [tag, language(tag)])]}
            onChange={(v) => setLocale(v === ALL ? "" : v)}
          />
        </div>
      )}
      <Stats stats={stats} loading={report.isPending} />
      <ChartBlock
        title={name}
        loading={report.isPending}
        empty={<Trans>Nothing has happened yet.</Trans>}
        rows={(report.data?.timeline ?? []).map((p) => ({ at: p.at, n: p[picked] }))}
        series={[{ key: "n", label: name, color: "var(--chart-1)" }]}
        name={times}
        format={num}
        bars
      />
      {report.data && (
        <>
          <Rest report={report.data} />
          <Replies report={report.data} />
          {!locale && whole.data && <ByLanguage b={b} report={whole.data} />}
          {b.click_tracking && <Links report={report.data} />}
          <CampaignVisits b={b} report={report.data} />
        </>
      )}
    </>
  )
}
