import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { DataTable } from "@/components/DataTable"
import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { useHome } from "@/features/overview/queries"
import { Card, Flush } from "@/features/reports/Card"
import { Delta } from "@/features/reports/Delta"
import { ratingShare, slaCounts, slaShare } from "@/features/reports/figures"
import type { Summary, SummaryRow } from "@/features/reports/summary/data"
import type { ReportValues } from "@/lib/api"
import { formatSpan } from "@/lib/format"
import { useSession } from "@/lib/session"

function Two({ to, main, sub }: { to?: string; main: React.ReactNode; sub?: React.ReactNode }) {
  const body = (
    <span className="flex flex-col items-end">
      <span>{main}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </span>
  )
  return to ? (
    <Link to={to} className="underline-offset-4 hover:underline focus-visible:underline">
      {body}
    </Link>
  ) : (
    body
  )
}

export function ProductsTable({ s, query }: { s: Summary; query: string }) {
  const { t, i18n } = useLingui()
  const home = useHome().data
  const { canManage } = useSession()
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const span = (x?: number) => (x === undefined ? "—" : formatSpan(x, i18n.locale))
  const scoped = (to: string, r: SummaryRow) =>
    `${to}${to.includes("?") ? "&" : "?"}${query}&product=${encodeURIComponent(r.product.id)}`
  const missing = s.rows.filter((r) => r.properties.length === 0)
  const missingNames = missing.map((r) => r.product.inbox.name).join(", ")
  const total: SummaryRow | undefined =
    s.rows.length > 1 && s.now
      ? {
          product: { id: "total" } as SummaryRow["product"],
          properties: [],
          visitors: s.visitors,
          now: s.now,
          before: s.before,
        }
      : undefined
  const rated = (v?: ReportValues) =>
    t`${number.format(v?.ratings?.good ?? 0)} good, ${number.format(v?.ratings?.bad ?? 0)} bad`
  return (
    <Card
      title={<Trans>Products</Trans>}
      note={s.rows.length > 0 ? <Plural value={s.rows.length} one="# product" other="# products" /> : undefined}
      footer={
        <>
          <span className="min-w-0 flex-1">
            <Trans>Every number opens that product’s report.</Trans>{" "}
            {missing.length > 0 && <Trans>{missingNames} has no visitor counter.</Trans>}
          </span>
          {missing.length > 0 && canManage && (
            <LinkButton variant="outline" size="sm" className="bg-background" to="/analytics/new">
              <Trans>Add a counter</Trans>
            </LinkButton>
          )}
        </>
      }
    >
      <Flush>
        <DataTable
          label={t`Products`}
          rows={s.rows}
          rowKey={(r) => r.product.id}
          loading={s.loading}
          total={total}
          empty={<Trans>No products yet</Trans>}
          columns={[
            {
              key: "product",
              head: t`Product`,
              text: true,
              cell: (r) =>
                r === total ? (
                  <span className="font-medium">
                    <Trans>All products</Trans>
                  </span>
                ) : (
                  <Link
                    to={`/products/${r.product.id}`}
                    className="flex items-center gap-2 font-medium hover:underline"
                  >
                    <ProductMark inbox={r.product.inbox} size="sm" />
                    <span className="truncate">{r.product.inbox.name}</span>
                  </Link>
                ),
            },
            {
              key: "visitors",
              head: t`Visitors`,
              cell: (r) =>
                r.visitors ? (
                  <Two
                    to={r === total ? undefined : scoped("/analytics", r)}
                    main={number.format(r.visitors.now)}
                    sub={r !== total && <Delta now={r.visitors.now} before={r.visitors.before} />}
                  />
                ) : (
                  "—"
                ),
            },
            {
              key: "opened",
              head: t`Came in`,
              cell: (r) => (
                <Two
                  to={r === total ? undefined : scoped("/reports", r)}
                  main={number.format(r.now?.opened ?? 0)}
                  sub={r !== total && <Delta now={r.now?.opened ?? 0} before={r.before?.opened} />}
                />
              ),
            },
            {
              key: "waiting",
              head: t`Waiting for a reply`,
              from: "sm",
              cell: (r) => {
                const n =
                  r === total
                    ? (home?.products ?? []).reduce((a, p) => a + p.waiting, 0)
                    : home?.products.find((p) => p.inbox_id === r.product.id)?.waiting
                return n === undefined ? (
                  "—"
                ) : (
                  <Two to={r === total ? undefined : scoped("/inbox", r)} main={number.format(n)} />
                )
              },
            },
            {
              key: "first",
              head: t`First reply`,
              from: "sm",
              cell: (r) => (
                <Two
                  to={r === total ? undefined : scoped("/reports?chart=first", r)}
                  main={span(r.now?.first_reply_median_seconds)}
                  sub={
                    r !== total &&
                    r.before?.first_reply_median_seconds !== undefined &&
                    t`before ${span(r.before.first_reply_median_seconds)}`
                  }
                />
              ),
            },
            {
              key: "rating",
              head: t`Satisfied`,
              from: "md",
              cell: (r) => {
                const x = ratingShare(r.now)
                return x === undefined ? (
                  "—"
                ) : (
                  <Two
                    to={r === total ? undefined : scoped("/reports/ratings", r)}
                    main={percent.format(x)}
                    sub={r !== total && rated(r.now)}
                  />
                )
              },
            },
            {
              key: "sla",
              head: t`SLA met`,
              from: "md",
              cell: (r) => {
                const x = slaShare(r.now)
                const breached = number.format(slaCounts(r.now).breached)
                return x === undefined ? (
                  "—"
                ) : (
                  <Two
                    to={r === total ? undefined : scoped("/reports/sla", r)}
                    main={percent.format(x)}
                    sub={r !== total && t`${breached} breached`}
                  />
                )
              },
            },
          ]}
        />
      </Flush>
    </Card>
  )
}
