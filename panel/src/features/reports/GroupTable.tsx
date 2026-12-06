import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { DataTable, type Column } from "@/components/DataTable"
import { PickSelect } from "@/components/PickSelect"
import { useProductReports, useReport } from "@/features/reports/data"
import { hasActivity, ratingShare, slaShare } from "@/features/reports/figures"
import type { ReportPeriod } from "@/features/reports/period"
import type { ChannelKind, ReportGroupBy, ReportValues } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { useProducts } from "@/lib/products"
import { isSupport, memberName, useLabels, useMembers, useTeams } from "@/lib/workspace"

const GROUPS: ReportGroupBy[] = ["inbox", "channel", "label", "team", "member"]

type Row = { key: string; name: string; v: ReportValues }

export function groupOf(period: ReportPeriod) {
  return GROUPS.find((g) => g === period.get("group")) ?? (period.product ? "channel" : "inbox")
}

function useGroups(period: ReportPeriod, by: ReportGroupBy) {
  const { t } = useLingui()
  const text = useEnumText()
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const members = useMembers().data ?? []
  const products = (useProducts() ?? []).filter((p) => (period.product ? p.id === period.product : isSupport(p.inbox)))
  const perProduct = by === "inbox"
  const report = useReport({ ...period.query, group_by: by }, period.valid && !perProduct)
  const each = useProductReports(perProduct && period.valid ? products.map((p) => p.id) : [], period.query)
  const name = (key: string | undefined) => {
    if (!key) return t`None`
    if (by === "label") return labels.find((x) => x.id === key)?.name ?? key
    if (by === "team") return teams.find((x) => x.id === key)?.name ?? key
    if (by === "channel") return text.channel[key as ChannelKind] ?? key
    const member = members.find((x) => x.id === key)
    return member ? memberName(member) : t`Deleted member`
  }
  const rows: Row[] = perProduct
    ? products.flatMap((p, i) => {
        const v = each[i]?.data?.totals
        return v && hasActivity(v) ? [{ key: p.id, name: p.inbox.name, v }] : []
      })
    : (report.data?.groups ?? []).map((g) => ({ key: g.key ?? "none", name: name(g.key), v: g.totals }))
  return { rows, loading: perProduct ? each.some((r) => r.isPending) : report.isPending }
}

export function GroupTable({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const by = groupOf(period)
  const { rows, loading } = useGroups(period, by)
  const [sort, setSort] = useState({ key: "opened", desc: true })
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const figures: {
    key: string
    head: string
    get: (v: ReportValues) => number | undefined
    format: (n: number) => string
    from?: Column<Row>["from"]
  }[] = [
    { key: "opened", head: t`Came in`, get: (v) => v.opened ?? 0, format: number.format },
    { key: "closed", head: t`Finished`, get: (v) => v.closed ?? 0, format: number.format, from: "md" },
    { key: "replies", head: t`Replies`, get: (v) => v.replies ?? 0, format: number.format, from: "md" },
    {
      key: "first",
      head: t`First reply`,
      get: (v) => v.first_reply_median_seconds,
      format: (s) => formatSpan(s, i18n.locale),
    },
    {
      key: "first90",
      head: t`90th percentile`,
      get: (v) => v.first_reply_p90_seconds,
      format: (s) => formatSpan(s, i18n.locale),
      from: "lg",
    },
    {
      key: "resolution",
      head: t`Resolved in`,
      get: (v) => v.resolution_median_seconds,
      format: (s) => formatSpan(s, i18n.locale),
      from: "md",
    },
    { key: "sla", head: t`SLA met`, get: slaShare, format: percent.format, from: "lg" },
    { key: "rating", head: t`Satisfied`, get: ratingShare, format: percent.format, from: "sm" },
  ]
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
  }
  return (
    <section className="flex flex-col gap-3">
      <div className="w-44">
        <PickSelect
          label={t`Group by`}
          value={by}
          options={GROUPS.map((g) => [g, names[g]])}
          onChange={(group) => period.set({ group })}
        />
      </div>
      <DataTable
        label={names[by]}
        rows={sorted}
        rowKey={(r) => r.key}
        loading={loading}
        empty={<Trans>Nothing was measured in this period.</Trans>}
        columns={[
          {
            key: "name",
            head: t`Name`,
            text: true,
            sort: sorter("name"),
            cell: (r) => <span className="font-medium">{r.name}</span>,
          },
          ...shown.map((f) => ({
            key: f.key,
            head: f.head,
            from: f.from,
            sort: sorter(f.key),
            cell: (r: Row) => {
              const n = f.get(r.v)
              return n !== undefined && f.format(n)
            },
          })),
        ]}
      />
    </section>
  )
}
