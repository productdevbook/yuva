import { Trans, useLingui } from "@lingui/react/macro"

import { DataTable } from "@/components/DataTable"
import { PickSelect } from "@/components/PickSelect"
import { Card, Flush } from "@/features/reports/Card"
import { useReport } from "@/features/reports/data"
import { Download } from "@/features/reports/Download"
import { ratingShare } from "@/features/reports/figures"
import { GROUPS, useGroups } from "@/features/reports/GroupTable"
import type { ReportPeriod } from "@/features/reports/period"
import { Marked, TargetHead } from "@/features/reports/targets/Marked"
import { missed } from "@/features/reports/targets/targets"
import type { ReportGroupBy, ReportValues } from "@/lib/api"

function Meter({ v }: { v: ReportValues }) {
  const good = v.ratings?.good ?? 0
  const bad = v.ratings?.bad ?? 0
  if (good + bad === 0) return null
  return (
    <span aria-hidden className="hidden h-2 w-20 gap-px sm:flex">
      <span className="h-full rounded-s-full bg-good" style={{ width: `${(good / (good + bad)) * 100}%` }} />
      {bad > 0 && <span className="h-full flex-1 rounded-e-full bg-late" />}
    </span>
  )
}

export function RatingsTable({ period }: { period: ReportPeriod }) {
  const { t, i18n } = useLingui()
  const by = GROUPS.find((g) => g === period.get("group")) ?? (period.product ? "channel" : "inbox")
  const now = useGroups(period, by)
  const before = useGroups({ ...period, query: { ...period.previous, granularity: period.query.granularity } }, by)
  const whole = useReport(period.query, period.valid).data
  const totals = whole?.totals
  const targets = whole?.targets
  const earlier = useReport(period.previous, period.valid).data?.totals
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const names: Record<ReportGroupBy, string> = {
    inbox: t`By product`,
    channel: t`By channel`,
    label: t`By label`,
    team: t`By team`,
    member: t`By member`,
    sla_policy: t`By SLA policy`,
  }
  const rows = now.rows
    .filter((r) => (r.v.closed ?? 0) > 0 || ratingShare(r.v) !== undefined)
    .toSorted((a, b) => (b.v.closed ?? 0) - (a.v.closed ?? 0))
  const old = (key: string) =>
    key === "total" ? ratingShare(earlier) : ratingShare(before.rows.find((r) => r.key === key)?.v)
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
            <Trans>A rating counts for the conversation’s product and the member it was assigned to.</Trans>
          </span>
          <Download query={{ ...period.query, group_by: by }} disabled={!period.valid} />
        </>
      }
    >
      <Flush>
        <DataTable
          label={names[by]}
          rows={rows}
          rowKey={(r) => r.key}
          loading={now.loading}
          total={totals && rows.length > 0 ? { key: "total", name: t`All`, v: totals } : undefined}
          empty={<Trans>Nothing was finished or rated in this period.</Trans>}
          columns={[
            { key: "name", head: t`Name`, text: true, cell: (r) => <span className="font-medium">{r.name}</span> },
            {
              key: "share",
              head: <TargetHead head={t`Satisfied`} targets={targets} metric="good_rating_share" />,
              cell: (r) => {
                const s = ratingShare(r.v)
                return (
                  <span className="inline-flex items-center justify-end gap-2">
                    <Meter v={r.v} />
                    {s === undefined ? (
                      "—"
                    ) : (
                      <Marked
                        missed={missed(r.key === "total" ? targets : (r.targets ?? targets), "good_rating_share", r.v)}
                      >
                        {percent.format(s)}
                      </Marked>
                    )}
                  </span>
                )
              },
            },
            { key: "good", head: t`Good`, from: "sm", cell: (r) => number.format(r.v.ratings?.good ?? 0) },
            { key: "bad", head: t`Bad`, from: "sm", cell: (r) => number.format(r.v.ratings?.bad ?? 0) },
            {
              key: "rated",
              head: t`Rated`,
              from: "md",
              cell: (r) => {
                const rated = (r.v.ratings?.good ?? 0) + (r.v.ratings?.bad ?? 0)
                const closed = r.v.closed ?? 0
                const ratedN = number.format(rated)
                const closedN = number.format(closed)
                return (
                  <span className="flex flex-col items-end">
                    {closed > 0 ? percent.format(Math.min(1, rated / closed)) : "—"}
                    <span className="text-xs text-muted-foreground">
                      <Trans>
                        {ratedN} of {closedN} finished
                      </Trans>
                    </span>
                  </span>
                )
              },
            },
            {
              key: "before",
              head: t`Previous period`,
              from: "md",
              cell: (r) => {
                const s = old(r.key)
                return s === undefined ? "—" : percent.format(s)
              },
            },
          ]}
        />
      </Flush>
    </Card>
  )
}
