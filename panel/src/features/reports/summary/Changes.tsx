import { Trans, useLingui } from "@lingui/react/macro"
import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  LifeBuoyIcon,
  SparkleIcon,
  type LucideIcon,
} from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ORDER, useInsightText } from "@/features/analytics/insightText"
import { useInsights } from "@/features/analytics/queries"
import { Card } from "@/features/reports/Card"
import { ratingShare, slaCounts } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import type { Summary } from "@/features/reports/summary/data"
import type { AnalyticsInsight, AnalyticsProperty, AnalyticsQuery } from "@/lib/api"
import { formatSpan } from "@/lib/format"
import { cn } from "@/lib/utils"

type Line = { key: string; icon: LucideIcon; tone: "up" | "down" | "new"; text: string; to: string; go: string }

function LineRow({ line }: { line: Line }) {
  const Icon = line.icon
  return (
    <li className="flex items-start gap-3 border-t px-4 py-2.5 sm:px-[18px]">
      <span
        className={cn(
          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
          line.tone === "up" ? "bg-chart-1/10 text-chart-1" : line.tone === "down" ? "bg-late/10 text-late" : "bg-muted"
        )}
      >
        <Icon aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-sm wrap-anywhere" dir="auto">
        {line.text}
      </span>
      <Link
        to={line.to}
        className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-primary hover:underline"
      >
        {line.go}
        <ArrowRightIcon className="size-3.5" />
      </Link>
    </li>
  )
}

function Group({ title, lines }: { title: React.ReactNode; lines: Line[] }) {
  if (lines.length === 0) return null
  return (
    <>
      <h3 className="border-t bg-band px-4 py-1.5 text-xs font-medium text-muted-foreground sm:px-[18px]">{title}</h3>
      <ul>
        {lines.map((l) => (
          <LineRow key={l.key} line={l} />
        ))}
      </ul>
    </>
  )
}

function Web({ property, range }: { property: AnalyticsProperty; range: { from: string; to: string } }) {
  const { t } = useLingui()
  const sentence = useInsightText()
  const base = { range, compare: { with: "previous" as const }, limit: 100, filters: [] }
  const bodies: AnalyticsQuery[] = [
    { ...base, metrics: ["visitors"], insights: true },
    { ...base, metrics: ["visitors"], dimensions: ["source"], insights: true },
    { ...base, metrics: ["visitors"], dimensions: ["page"], insights: true },
  ]
  const q = useInsights(property.id, bodies)
  const root = `/analytics/${property.id}`
  const link = (x: AnalyticsInsight): [string, string] =>
    x.kind === "support_hotspot"
      ? [`${root}/support`, t`Questions`]
      : x.dimension === "source" || x.dimension === "channel"
        ? [`${root}/sources`, t`Sources`]
        : x.dimension
          ? [`${root}/pages`, t`Pages`]
          : [root, t`Visitors`]
  const lines: Line[] = (q.data ?? [])
    .toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    .slice(0, 4)
    .map((x, i) => {
      const fresh = x.kind === "new_value" || x.kind === "metric_new" || !x.previous || x.change === undefined
      const [to, go] = link(x)
      return {
        key: `${property.id}-${i}`,
        icon:
          x.kind === "support_hotspot"
            ? LifeBuoyIcon
            : fresh
              ? SparkleIcon
              : x.change! >= 0
                ? ArrowUpRightIcon
                : ArrowDownRightIcon,
        tone: fresh || x.kind === "support_hotspot" ? "new" : x.change! >= 0 ? "up" : "down",
        text: sentence(x),
        to,
        go,
      }
    })
  const name = property.name
  return <Group title={<Trans>Web and apps · {name}</Trans>} lines={lines} />
}

function useSupportLines(s: Summary): Line[] {
  const { t, i18n } = useLingui()
  const { now, before } = s
  if (!now || !before) return []
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const number = new Intl.NumberFormat(i18n.locale)
  const span = (x: number) => formatSpan(x, i18n.locale)
  const lines: Line[] = []
  const rel = (a?: number, b?: number) => (a !== undefined && b ? a / b - 1 : undefined)
  const first = rel(now.first_reply_median_seconds, before.first_reply_median_seconds)
  if (first !== undefined && Math.abs(first) >= 0.2) {
    const part = percent.format(Math.abs(first))
    const a = span(now.first_reply_median_seconds!)
    const b = span(before.first_reply_median_seconds!)
    lines.push({
      key: "first",
      icon: first > 0 ? ArrowUpRightIcon : ArrowDownRightIcon,
      tone: first > 0 ? "down" : "up",
      text:
        first > 0
          ? t`First reply ${part} slower: now ${a}, before ${b}.`
          : t`First reply ${part} faster: now ${a}, before ${b}.`,
      to: "/reports?chart=first",
      go: t`Support`,
    })
  }
  const opened = rel(now.opened, before.opened)
  if (opened !== undefined && Math.abs(opened) >= 0.2) {
    const part = percent.format(Math.abs(opened))
    const a = number.format(now.opened ?? 0)
    const b = number.format(before.opened ?? 0)
    lines.push({
      key: "opened",
      icon: opened > 0 ? ArrowUpRightIcon : ArrowDownRightIcon,
      tone: opened > 0 ? "up" : "down",
      text:
        opened > 0
          ? t`Conversations coming in rose ${part}: now ${a}, before ${b}.`
          : t`Conversations coming in fell ${part}: now ${a}, before ${b}.`,
      to: "/reports",
      go: t`Conversations`,
    })
  }
  const breached = slaCounts(now).breached
  const was = slaCounts(before).breached
  if (breached > was && breached - was >= Math.max(3, was * 0.2)) {
    const a = number.format(breached)
    const b = number.format(was)
    lines.push({
      key: "sla",
      icon: ArrowUpRightIcon,
      tone: "down",
      text: t`Response time targets were breached ${a} times; before ${b}.`,
      to: "/reports/sla",
      go: t`Breaches`,
    })
  }
  const good = ratingShare(now)
  const wasGood = ratingShare(before)
  if (good !== undefined && wasGood !== undefined && Math.abs(good - wasGood) >= 0.03) {
    const a = percent.format(good)
    const b = percent.format(wasGood)
    lines.push({
      key: "rating",
      icon: good > wasGood ? ArrowUpRightIcon : ArrowDownRightIcon,
      tone: good > wasGood ? "up" : "down",
      text: t`Satisfied ${a}; before ${b}.`,
      to: "/reports/ratings",
      go: t`Ratings`,
    })
  }
  return lines
}

export function Changes({ s, period }: { s: Summary; period: ReportPeriod }) {
  const support = useSupportLines(s)
  return (
    <Card
      title={<Trans>What changed</Trans>}
      text={<Trans>What stands out against the compared days. Each line opens where the change is seen.</Trans>}
      footer={
        <Trans>
          Web changes come from each site’s counter. Support lines appear when a figure moves by at least 20% or 3
          points.
        </Trans>
      }
    >
      {s.properties.slice(0, 3).map((p) => (
        <Web key={p.id} property={p} range={period.range} />
      ))}
      <Group title={<Trans>Support</Trans>} lines={support} />
      {support.length === 0 && (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground sm:px-[18px]">
          <Trans>Support figures stayed close to the compared days.</Trans>
        </p>
      )}
    </Card>
  )
}
