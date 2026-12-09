import { Trans, useLingui } from "@lingui/react/macro"

import { ChartBlock } from "@/components/ChartBlock"
import { Choices } from "@/components/Choices"
import { DataTable, type Column } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { offersPersistent, useCurrentProperty } from "@/features/analytics/current"
import { useRetention, type RetentionGrain } from "@/features/analytics/queries"
import { QueryProblem } from "@/features/analytics/QueryProblem"
import { Card, CardBody, Flush } from "@/features/reports/Card"
import { Sentence, Value } from "@/features/reports/Sentence"
import { useAddress } from "@/hooks/use-address"
import type { AnalyticsCohort, AnalyticsProperty } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"

const GRAINS: RetentionGrain[] = ["day", "week", "month"]

function shareAt(cohorts: AnalyticsCohort[], k: number) {
  const parts = cohorts
    .filter((c) => c.visitors > 0 && c.periods[k] !== undefined)
    .map((c) => c.periods[k]! / c.visitors)
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : undefined
}

function average(cohorts: AnalyticsCohort[]): AnalyticsCohort | undefined {
  if (cohorts.length < 2) return undefined
  const visitors = Math.round(cohorts.reduce((n, c) => n + c.visitors, 0) / cohorts.length)
  const width = Math.max(...cohorts.map((c) => c.periods.length))
  const periods = Array.from({ length: width }, (_, k) => {
    const s = shareAt(cohorts, k)
    return s === undefined ? undefined : s * visitors
  })
  return { cohort: "", visitors, periods: periods.filter((x) => x !== undefined) as number[] }
}

function Lead({ cohorts, grain }: { cohorts: AnalyticsCohort[]; grain: RetentionGrain }) {
  const { i18n } = useLingui()
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const first = shareAt(cohorts, 1)
  const fourth = shareAt(cohorts, 4)
  if (first === undefined) return null
  const a = percent.format(first)
  const b = fourth === undefined ? "" : percent.format(fourth)
  return (
    <Sentence>
      {grain === "day" ? (
        <Trans>
          Of first-time visitors <Value>{a}</Value> come back a day later.
        </Trans>
      ) : grain === "month" ? (
        <Trans>
          Of first-time visitors <Value>{a}</Value> come back a month later.
        </Trans>
      ) : (
        <Trans>
          Of first-time visitors <Value>{a}</Value> come back a week later.
        </Trans>
      )}{" "}
      {b &&
        (grain === "day" ? (
          <Trans>
            On the fourth day it is <Value>{b}</Value>.
          </Trans>
        ) : grain === "month" ? (
          <Trans>
            In the fourth month it is <Value>{b}</Value>.
          </Trans>
        ) : (
          <Trans>
            In the fourth week it is <Value>{b}</Value>.
          </Trans>
        ))}
    </Sentence>
  )
}

function Curve({ cohorts, grain }: { cohorts: AnalyticsCohort[]; grain: RetentionGrain }) {
  const { t, i18n } = useLingui()
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const sorted = cohorts.toSorted((a, b) => a.cohort.localeCompare(b.cohort))
  const half = Math.floor(sorted.length / 2)
  if (half < 1) return null
  const older = sorted.slice(0, half)
  const newer = sorted.slice(half)
  const head = (i: number) => ({ day: t`Day ${i}`, week: t`Week ${i}`, month: t`Month ${i}` })[grain]
  const rows = [1, 2, 3, 4].map((k) => ({ at: String(k), newer: shareAt(newer, k), older: shareAt(older, k) }))
  if (rows.every((r) => r.newer === undefined && r.older === undefined)) return null
  return (
    <Card>
      <CardBody className="pt-3.5">
        <ChartBlock
          title={t`Came back, first four`}
          rows={rows}
          series={[
            { key: "newer", label: t`Newer half of the cohorts`, color: "var(--chart-1)" },
            { key: "older", label: t`Older half of the cohorts`, color: "var(--chart-3)", dashed: true },
          ]}
          name={(at) => head(Number(at))}
          format={(v) => percent.format(v)}
          decimals
        />
      </CardBody>
    </Card>
  )
}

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
      cell: (c) => (c.cohort ? day.format(new Date(`${c.cohort}T12:00:00Z`)) : t`Average`),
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
      total={average(cohorts)}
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
    <div className="flex flex-col gap-4 lg:gap-6">
      {q.data && <Lead cohorts={q.data.cohorts} grain={grain} />}
      <Card
        title={<Trans>Visitors who came back</Trans>}
        text={
          <Trans>
            Each row is the visitors who came for the first time then; each cell, the share of them who came back later.
          </Trans>
        }
        footer={
          <span>
            <Trans>Consented visitors only</Trans>.{" "}
            {built ? <Trans>Rebuilt every hour, last at {built}.</Trans> : <Trans>Rebuilt every hour.</Trans>}
          </span>
        }
        actions={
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
        }
      >
        <QueryProblem error={q.error} />
        {!q.error && (
          <Flush>
            <Cohorts cohorts={q.data?.cohorts ?? []} grain={grain} loading={q.isPending} />
          </Flush>
        )}
      </Card>
      {q.data && <Curve cohorts={q.data.cohorts} grain={grain} />}
    </div>
  )
}
