import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Link } from "@hamur/adapter-react"

import { DataTable, type Column } from "@/components/DataTable"
import { PickSelect } from "@/components/PickSelect"
import { ProductMark } from "@/components/ProductMark"
import { Card, Flush } from "@/features/reports/Card"
import { useProductReports, useReport } from "@/features/reports/data"
import { Download } from "@/features/reports/Download"
import { hasActivity, ratingShare, slaShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import { Marked, TargetHead } from "@/features/reports/targets/Marked"
import { missed, type ReportTarget, type TargetMetric } from "@/features/reports/targets/targets"
import type { ChannelKind, ReportGroupBy, ReportValues } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { useProducts } from "@/lib/products"
import { isSupport, memberName, useLabels, useMembers, useSlaPolicies, useTeams } from "@/lib/workspace"

export const GROUPS: ReportGroupBy[] = ["inbox", "channel", "label", "team", "member"]

type Row = { key: string; name: string; v: ReportValues; targets?: ReportTarget[] }

export function groupOf(period: ReportPeriod) {
  return GROUPS.find((g) => g === period.get("group")) ?? (period.product ? "channel" : "inbox")
}

export function useGroups(period: ReportPeriod, by: ReportGroupBy) {
  const { t } = useLingui()
  const text = useEnumText()
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const members = useMembers().data ?? []
  const products = (useProducts() ?? []).filter((p) => (period.product ? p.id === period.product : isSupport(p.inbox)))
  const perProduct = by === "inbox"
  const policies = useSlaPolicies().data ?? []
  const report = useReport(
    { ...period.query, group_by: by, ...(by === "sla_policy" ? { metrics: ["sla"] } : {}) },
    period.valid && !perProduct
  )
  const each = useProductReports(perProduct && period.valid ? products.map((p) => p.id) : [], period.query)
  const name = (key: string | undefined) => {
    if (!key) return t`None`
    if (by === "label") return labels.find((x) => x.id === key)?.name ?? key
    if (by === "team") return teams.find((x) => x.id === key)?.name ?? key
    if (by === "channel") return text.channel[key as ChannelKind] ?? key
    if (by === "sla_policy") return policies.find((x) => x.id === key)?.name ?? t`Deleted policy`
    const member = members.find((x) => x.id === key)
    return member ? memberName(member) : t`Deleted member`
  }
  const rows: Row[] = perProduct
    ? products.flatMap((p, i) => {
        const v = each[i]?.data?.totals
        return v && hasActivity(v) ? [{ key: p.id, name: p.inbox.name, v, targets: each[i]?.data?.targets }] : []
      })
    : (report.data?.groups ?? []).map((g) => ({
        key: g.key ?? "none",
        name: name(g.key),
        v: g.totals,
        targets: report.data?.targets,
      }))
  return { rows, loading: perProduct ? each.some((r) => r.isPending) : report.isPending }
}

export function GroupTable({
  period,
  totals,
  targets,
}: {
  period: ReportPeriod
  totals?: ReportValues
  targets?: ReportTarget[]
}) {
  const { t, i18n } = useLingui()
  const by = groupOf(period)
  const { rows, loading } = useGroups(period, by)
  const products = useProducts()
  const product = (id: string) => products?.find((p) => p.id === id)
  const [sort, setSort] = useState({ key: "opened", desc: true })
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const figures: {
    key: string
    head: string
    get: (v: ReportValues) => number | undefined
    format: (n: number) => string
    from?: Column<Row>["from"]
    metric?: TargetMetric
  }[] = [
    { key: "opened", head: t`Came in`, get: (v) => v.opened ?? 0, format: number.format },
    { key: "closed", head: t`Finished`, get: (v) => v.closed ?? 0, format: number.format, from: "md" },
    { key: "replies", head: t`Replies`, get: (v) => v.replies ?? 0, format: number.format, from: "md" },
    {
      key: "first",
      head: t`First reply`,
      get: (v) => v.first_reply_median_seconds,
      format: (s) => formatSpan(s, i18n.locale),
      metric: "first_reply_median",
    },
    {
      key: "first90",
      head: t`90th percentile`,
      get: (v) => v.first_reply_p90_seconds,
      format: (s) => formatSpan(s, i18n.locale),
      from: "lg",
      metric: "first_reply_p90",
    },
    {
      key: "resolution",
      head: t`Resolved in`,
      get: (v) => v.resolution_median_seconds,
      format: (s) => formatSpan(s, i18n.locale),
      from: "md",
      metric: "resolution_median",
    },
    { key: "sla", head: t`SLA met`, get: slaShare, format: percent.format, from: "lg", metric: "sla_met_share" },
    {
      key: "rating",
      head: t`Satisfied`,
      get: ratingShare,
      format: percent.format,
      from: "sm",
      metric: "good_rating_share",
    },
  ]
  const hasTargets = !!targets?.length || rows.some((r) => r.targets?.length)
  const shown = figures.filter((f) => loading || rows.some((r) => f.get(r.v) !== undefined))
  const picked = figures.find((f) => f.key === sort.key)
  const sorted = rows.toSorted((a, b) => {
    if (!picked) return a.name.localeCompare(b.name, i18n.locale) * (sort.desc ? -1 : 1)
    const x = picked.get(a.v)
    const y = picked.get(b.v)
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined)
    return sort.desc ? y - x : x - y
  })
  const sorter = (key: string) => ({
    active: sort.key === key,
    desc: sort.desc,
    onSort: () => setSort({ key, desc: sort.key === key ? !sort.desc : key !== "name" }),
  })
  const names: Record<ReportGroupBy, string> = {
    inbox: t`By product`,
    channel: t`By channel`,
    label: t`By label`,
    team: t`By team`,
    member: t`By member`,
    sla_policy: t`By SLA policy`,
  }
  const all: Record<ReportGroupBy, string> = {
    inbox: t`All products`,
    channel: t`All channels`,
    label: t`All labels`,
    team: t`All teams`,
    member: t`Everyone`,
    sla_policy: t`All SLA policies`,
  }
  return (
    <Card
      title={names[by]}
      actions={
        <div className="w-40">
          <PickSelect
            label={t`Group by`}
            value={by}
            options={GROUPS.map((g) => [g, names[g]])}
            onChange={(group) => period.set({ group })}
          />
        </div>
      }
      footer={
        <>
          <span className="min-w-0 flex-1">
            <Trans>The total also counts conversations that belong to none of the rows.</Trans>{" "}
            {hasTargets && <Trans>A cross marks a figure that misses its target.</Trans>}
          </span>
          <Download query={{ ...period.query, group_by: by }} disabled={!period.valid} />
        </>
      }
    >
      <Flush>
        <DataTable
          label={names[by]}
          rows={sorted}
          rowKey={(r) => r.key}
          loading={loading}
          total={totals && rows.length > 0 ? { key: "total", name: all[by], v: totals } : undefined}
          empty={<Trans>Nothing was measured in this period.</Trans>}
          columns={[
            {
              key: "name",
              head: t`Name`,
              text: true,
              sort: sorter("name"),
              cell: (r) =>
                by === "inbox" && r.key !== "total" ? (
                  <Link
                    to={`/inbox?product=${encodeURIComponent(r.key)}`}
                    className="flex min-w-0 items-center gap-2 font-medium hover:underline"
                  >
                    {product(r.key) && <ProductMark inbox={product(r.key)!.inbox} size="sm" />}
                    <span className="truncate">{r.name}</span>
                  </Link>
                ) : (
                  <span className="font-medium">{r.name}</span>
                ),
            },
            ...shown.map((f) => ({
              key: f.key,
              head: <TargetHead head={f.head} targets={targets} metric={f.metric} />,
              from: f.from,
              sort: sorter(f.key),
              cell: (r: Row) => {
                const n = f.get(r.v)
                if (n === undefined) return "—"
                return (
                  <Marked missed={!!f.metric && missed(r.key === "total" ? targets : r.targets, f.metric, r.v)}>
                    {f.format(n)}
                  </Marked>
                )
              },
            })),
          ]}
        />
      </Flush>
    </Card>
  )
}
