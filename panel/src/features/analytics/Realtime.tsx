import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Bars } from "@/components/Bars"
import { ChartBlock } from "@/components/ChartBlock"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Skeleton } from "@/components/ui/skeleton"
import { Attribution } from "@/features/analytics/Attribution"
import { useCurrentProperty } from "@/features/analytics/current"
import { useRealtime, useShare } from "@/features/analytics/queries"
import { flag, formatCompact, useAnalyticsText, valueText } from "@/features/analytics/text"
import { Card, CardBody } from "@/features/reports/Card"
import { useNow } from "@/hooks/use-now"
import type { AnalyticsFilterDimension } from "@/lib/api"
import { formatRelative } from "@/lib/format"

function Top({
  title,
  dim,
  items,
}: {
  title: string
  dim: AnalyticsFilterDimension
  items: { value: string; visitors: number }[]
}) {
  const { i18n } = useLingui()
  const text = useAnalyticsText()
  if (items.length === 0) return null
  return (
    <Card title={title}>
      <CardBody>
        <Bars
          label={title}
          rows={items.map((it) => ({
            key: it.value,
            label: `${dim === "country" ? `${flag(it.value)} ` : ""}${valueText(text, dim, it.value, i18n.locale)}`,
            value: it.visitors,
            shown: formatCompact(it.visitors, i18n.locale),
          }))}
        />
      </CardBody>
    </Card>
  )
}

export function Realtime() {
  const { t, i18n } = useLingui()
  const text = useAnalyticsText()
  const property = useCurrentProperty()
  const share = useShare()
  const live = useRealtime(property.id)
  const r = live.data
  const fmt = new Intl.NumberFormat(i18n.locale)
  const time = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" })
  const now = useNow(15_000)
  if (!r) return live.error ? <ErrorAlert error={live.error} /> : <Skeleton className="h-64 w-full" />
  const goalsText = (r.goals ?? [])
    .filter((g) => g.conversions > 0)
    .map((g) => `${g.name} ${fmt.format(g.conversions)}`)
    .join(", ")
  const last = r.minutes.findLast((m) => m.pageviews > 0)?.at ?? (share ? undefined : property.last_event_at)
  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <Card footer={<Trans>Only totals are shown. There is no list of individual visitors.</Trans>}>
        <div className="flex flex-wrap items-end gap-x-10 gap-y-4 p-4 sm:px-[18px]">
          <p className="flex flex-col gap-1">
            <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <span aria-hidden className="size-2 rounded-full bg-good" />
              <Trans>Visitors in the last 30 minutes</Trans>
            </span>
            <span className="text-5xl leading-tight font-medium tracking-tight tabular-nums">
              {fmt.format(r.visitors)}
            </span>
          </p>
          <dl className="flex flex-wrap gap-x-8 gap-y-3 sm:ms-auto [&>div]:flex [&>div]:flex-col [&_dd]:text-lg [&_dd]:font-medium [&_dd]:tabular-nums [&_dt]:text-[13px] [&_dt]:text-muted-foreground">
            {!share && (
              <div>
                <dt>
                  <Trans>Visitors today</Trans>
                </dt>
                <dd>{fmt.format(property.visitors_today)}</dd>
              </div>
            )}
            {last && (
              <div>
                <dt>
                  <Trans>Last event</Trans>
                </dt>
                <dd>{formatRelative(last, i18n.locale, now)}</dd>
              </div>
            )}
            {r.open_chats !== undefined && property.inbox_id && (
              <div>
                <dt>
                  <Trans>Open live chats</Trans>
                </dt>
                <dd>
                  <Link
                    to={`/inbox?${new URLSearchParams({ product: property.inbox_id, channel_kind: "chat" }).toString()}`}
                    className="hover:underline"
                  >
                    <Plural value={r.open_chats} one="# conversation" other="# conversations" />
                  </Link>
                </dd>
              </div>
            )}
            {r.goal_conversions !== undefined && (
              <div>
                <dt>
                  <Trans>Goals in the last 30 minutes</Trans>
                </dt>
                <dd title={goalsText || undefined}>
                  <Plural value={r.goal_conversions} one="# completion" other="# completions" />
                </dd>
              </div>
            )}
          </dl>
        </div>
      </Card>
      <Card>
        <CardBody className="pt-3.5">
          <ChartBlock
            title={text.title.perMinute}
            bars
            rows={r.minutes.map((m) => ({ at: m.at, pageviews: m.pageviews }))}
            series={[{ key: "pageviews", label: text.metric.pageviews, color: "var(--chart-1)" }]}
            name={(at) => (at ? time.format(new Date(at)) : "")}
            format={(v) => fmt.format(v)}
          />
        </CardBody>
      </Card>
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Top title={text.title.pages} dim="page" items={r.pages} />
        <Top title={t`Sources`} dim="source" items={r.sources} />
        <Top title={t`Countries`} dim="country" items={r.countries} />
      </div>
      <Attribution propertyId={property.id} />
    </div>
  )
}
