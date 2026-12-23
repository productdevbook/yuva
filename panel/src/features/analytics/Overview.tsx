import { Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import type { Stat } from "@/components/Stats"
import { Box } from "@/features/analytics/Box"
import { FigureChart } from "@/features/analytics/FigureChart"
import { useCurrentProperty } from "@/features/analytics/current"
import { deviceCard, groupDimensions, type Group } from "@/features/analytics/dimensions"
import { SUPPORT_FILTERS } from "@/features/analytics/insightText"
import { useAnalytics, useRealtime, useShare } from "@/features/analytics/queries"
import { scopeOf, useView } from "@/features/analytics/state"
import { formatMetric, lowerIsBetter, num, useAnalyticsText, type NumMetric } from "@/features/analytics/text"
import { change } from "@/features/overview/data"
import { openBucket } from "@/lib/openBucket"

const METRICS: NumMetric[] = ["visitors", "visits", "pageviews", "views_per_visit", "bounce_rate", "visit_duration"]

function useFigures() {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const share = useShare()
  const { view, setMetric } = useView()
  const linked = !!property.inbox_id && !share
  const traffic = useAnalytics(property.id, {
    metrics: METRICS,
    range: view.range,
    ...scopeOf(view),
    compare: view.compare ?? { with: "previous" },
  })
  const support = useAnalytics(
    property.id,
    {
      dataset: "support",
      metrics: ["conversations"],
      range: view.range,
      filters: view.filters.filter((f) => SUPPORT_FILTERS.includes(f.dimension)),
    },
    linked
  )
  const now = traffic.data?.totals
  const before = traffic.data?.comparison?.totals
  const meta = traffic.data?.meta
  const changeNote =
    meta && openBucket([meta.to], "day", meta.timezone).partial
      ? t`Includes today so far; the days it is compared with are whole`
      : undefined
  const pick = (m: NumMetric) => ({ picked: view.metric === m, onPick: () => setMetric(m) })
  const stats: Stat[] = METRICS.map((m) => ({
    key: m,
    label: text.metric[m],
    help: text.metricHelp[m],
    value: formatMetric(m, num(now, m), i18n.locale),
    change: change(num(now, m), num(before, m)),
    goodDown: lowerIsBetter(m),
    changeNote,
    note: num(before, m) === undefined ? undefined : t`before ${formatMetric(m, num(before, m), i18n.locale)}`,
    ...pick(m),
  }))
  const asked = support.data?.totals.conversations
  if (linked && asked !== undefined) {
    const visitors = num(now, "visitors") ?? 0
    const part = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 1 }).format(
      visitors ? asked / visitors : 0
    )
    stats.splice(Math.min(3, stats.length), 0, {
      key: "conversations",
      label: t`Started a conversation`,
      value: formatMetric("conversations", asked, i18n.locale),
      note: visitors > 0 && asked > 0 ? t`${part} of visitors` : undefined,
      ...pick("conversations"),
    })
  }
  return { stats, loading: traffic.isPending }
}

function Now() {
  const { i18n } = useLingui()
  const property = useCurrentProperty()
  const share = useShare()
  const live = useRealtime(property.id, !share || share.views.includes("realtime")).data
  if (!live?.visitors) return null
  const n = new Intl.NumberFormat(i18n.locale).format(live.visitors)
  return (
    <Link
      to={share ? `/share/${share.token}/realtime` : `/analytics/${property.id}/realtime`}
      className="y-note y-in hover:underline"
    >
      <ActivityIcon aria-hidden className="y-i" size={16} />
      <p className="y-s13">
        <b>
          <Trans>{n} visitors in the last 30 minutes</Trans>
        </b>
      </p>
    </Link>
  )
}

export function Overview() {
  const { t } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const share = useShare()
  const { view } = useView()
  const { stats, loading } = useFigures()
  const boxes: { group: Group; title: string; dims: React.ComponentProps<typeof Box>["dims"] }[] = [
    { group: "sources", title: t`Sources`, dims: ["channel", "source", "utm_campaign"] },
    { group: "pages", title: text.title.top, dims: ["page", "entry_page", "exit_page"] },
    { group: "locations", title: t`Locations`, dims: groupDimensions("locations", property) },
    { group: "devices", title: t`Devices`, dims: deviceCard(property) },
  ]
  return (
    <div className="flex flex-col gap-4">
      <Now />
      <FigureChart label={t`Figures`} stats={stats} loading={loading} metric={view.metric} />
      <div className="y-grid2 items-start">
        {boxes
          .filter((b) => !share || share.views.includes(b.group))
          .map((b) => (
            <Box key={b.group} {...b} />
          ))}
      </div>
    </div>
  )
}
