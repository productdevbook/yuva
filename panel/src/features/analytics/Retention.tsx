import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { DataTable, type Column } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { offersPersistent, useCurrentProperty } from "@/features/analytics/current"
import { useRetention, type RetentionGrain } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { useAddress } from "@/hooks/use-address"
import type { AnalyticsCohort, AnalyticsProperty } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"

const GRAINS: RetentionGrain[] = ["day", "week", "month"]

function Cohorts({ cohorts, grain, loading }: { cohorts: AnalyticsCohort[]; grain: RetentionGrain; loading: boolean }) {
  const { t, i18n } = useLingui()
  const n = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const day = new Intl.DateTimeFormat(i18n.locale, {
    ...(grain === "month" ? { month: "long", year: "numeric" } : { dateStyle: "medium" }),
    timeZone: "UTC",
  })
  const width = Math.max(1, ...cohorts.map((c) => c.periods.length))
  const head = (i: number) => ({ day: t`Day ${i}`, week: t`Week ${i}`, month: t`Month ${i}` })[grain]
  const columns: Column<AnalyticsCohort>[] = [
    {
      key: "cohort",
      head: { day: t`First day`, week: t`First week`, month: t`First month` }[grain],
      text: true,
      cell: (c) => day.format(new Date(`${c.cohort}T12:00:00Z`)),
    },
    { key: "visitors", head: t`Visitors`, cell: (c) => n.format(c.visitors) },
    ...Array.from({ length: width - 1 }, (_, k): Column<AnalyticsCohort> => ({
      key: `p${k + 1}`,
      head: head(k + 1),
      cell: ({ periods, visitors }) => {
        const back = periods[k + 1]
        if (back === undefined) return null
        const part = visitors ? back / visitors : 0
        return (
          <span
            title={`${n.format(back)} / ${n.format(visitors)}`}
            className="block rounded-sm px-2 py-1"
            style={{
              background: `color-mix(in oklab, var(--chart-1) ${Math.round(6 + part * 44)}%, transparent)`,
            }}
          >
            {percent.format(part)}
          </span>
        )
      },
    })),
  ]
  return (
    <DataTable
      label={t`Visitors who came back`}
      rows={cohorts.toReversed()}
      rowKey={(c) => c.cohort}
      loading={loading}
      columns={columns}
      empty={
        <Trans>
          Cohorts fill once visitors agree to a persistent id and come back. The numbers are rebuilt every hour.
        </Trans>
      }
    />
  )
}

function NeedsConsent({ p }: { p: AnalyticsProperty }) {
  const { canManage } = useSession()
  const children = p.audience === "children"
  return (
    <EmptyPage
      title={<Trans>Retention needs consent features</Trans>}
      text={
        children ? (
          <Trans>Properties for children never keep an id on the device, so they have no retention.</Trans>
        ) : (
          <Trans>
            Without cookies a visitor is new every day, so nobody can be followed from one day to the next. Only
            visitors who agree to a persistent id in your consent tool show up here.
          </Trans>
        )
      }
      action={
        canManage &&
        !children && (
          <LinkButton variant="outline" to={`/analytics/${p.id}/settings?tab=tracking`}>
            <Trans>Open consent features</Trans>
          </LinkButton>
        )
      }
    />
  )
}

export function Retention() {
  const { t, i18n } = useLingui()
  const property = useCurrentProperty()
  const { params, set } = useAddress()
  const grain = GRAINS.find((g) => g === params.get("grain")) ?? "week"
  const on = offersPersistent(property)
  const q = useRetention(property.id, grain, on)
  if (!on) return <NeedsConsent p={property} />
  const built = q.data?.built_at ? formatDateTime(q.data.built_at, i18n.locale) : ""
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          <Trans>Visitors who came back</Trans>
        </h2>
        <Choices
          size="sm"
          label={t`Cohorts by`}
          value={grain}
          onChange={(v) => set({ grain: v === "week" ? "" : v })}
          options={[
            ["day", t`Days`],
            ["week", t`Weeks`],
            ["month", t`Months`],
          ]}
        />
      </div>
      <QueryProblem error={q.error} />
      {!q.error && <Cohorts cohorts={q.data?.cohorts ?? []} grain={grain} loading={q.isPending} />}
      <p className="text-xs text-muted-foreground">
        <Trans>Consented visitors only</Trans>.{" "}
        {built ? <Trans>Rebuilt every hour, last at {built}.</Trans> : <Trans>Rebuilt every hour.</Trans>}
      </p>
    </section>
  )
}
