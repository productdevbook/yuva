import { Trans, useLingui } from "@lingui/react/macro"

import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { SettingsPart } from "@/components/SettingsPart"
import { Stats } from "@/components/Stats"
import { Skeleton } from "@/components/ui/skeleton"
import { useHealth } from "@/features/analytics/queries"
import { dropped } from "@/features/analytics/settings/healthCounts"
import type { AnalyticsDropCounts, AnalyticsHealthDay, AnalyticsProperty } from "@/lib/api"
import { formatDate, formatDateTime } from "@/lib/format"

export function Health({ p }: { p: AnalyticsProperty }) {
  const { t, i18n } = useLingui()
  const health = useHealth(p.id, 30)
  const h = health.data
  const fmt = new Intl.NumberFormat(i18n.locale)
  if (!h) return health.error ? <ErrorAlert error={health.error} /> : <Skeleton className="h-64 w-full" />
  const reasons: [keyof AnalyticsDropCounts, string][] = [
    ["bot", t`Bots`],
    ["rate", t`Rate limits`],
    ["origin", t`Other sites`],
    ["excluded", t`Excluded`],
    ["over_limit", t`Monthly limit`],
    ["invalid", t`Invalid`],
    ["late", t`Too late`],
    ["buffer", t`Server busy`],
  ]
  const geo = h.geoip
  const database = { dbip: "DB-IP Lite", file: t`The server’s own database`, off: t`Off` }[geo.source]
  const seen = reasons.filter(([k]) => h.totals.dropped[k] > 0)
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  return (
    <>
      <SettingsPart title={<Trans>The last 30 days</Trans>}>
        <Stats
          stats={[
            { key: "accepted", label: t`Counted`, value: fmt.format(h.totals.accepted) },
            { key: "dropped", label: t`Dropped`, value: fmt.format(dropped(h.totals.dropped)) },
            { key: "scrubbed", label: t`Had an address removed`, value: fmt.format(h.totals.scrubbed) },
          ]}
        />
        <Facts
          rows={[
            [t`Last event`, h.last_event_at ? formatDateTime(h.last_event_at, i18n.locale) : t`None yet`],
            [t`Detailed records kept since`, day(h.raw_window_from)],
            [t`Days waiting to be summed up`, fmt.format(h.pending_rollup_days)],
            [
              t`Location database`,
              <>
                {database}
                {geo.built_at && ` · ${formatDate(geo.built_at, i18n.locale)}`}
                {geo.error && <span className="block text-destructive">{geo.error}</span>}
              </>,
            ],
          ]}
        />
      </SettingsPart>
      <SettingsPart
        title={<Trans>Per day</Trans>}
        text={
          <Trans>
            Visitors with Do Not Track or Global Privacy Control send nothing, so they are not counted here either.
            Nothing about a dropped event is kept but its count.
          </Trans>
        }
      >
        <DataTable
          label={t`Per day`}
          rows={h.days}
          rowKey={(d) => d.day}
          columns={[
            { key: "day", head: t`Day`, text: true, cell: (d) => day(d.day) },
            { key: "accepted", head: t`Counted`, cell: (d) => fmt.format(d.accepted) },
            { key: "dropped", head: t`Dropped`, cell: (d) => fmt.format(dropped(d.dropped)) },
            ...seen.map(([k, label]) => ({
              key: k,
              head: label,
              from: "md" as const,
              cell: (d: AnalyticsHealthDay) => fmt.format(d.dropped[k]),
            })),
          ]}
        />
      </SettingsPart>
    </>
  )
}
