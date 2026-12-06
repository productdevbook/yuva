import { Trans, useLingui } from "@lingui/react/macro"
import { PackageIcon } from "lucide-react"
import { Link } from "react-router"

import { PlaceTabs } from "@/app/PlaceTabs"
import { Change } from "@/components/Change"
import { ChartBlock } from "@/components/ChartBlock"
import { DataTable, type Column } from "@/components/DataTable"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { ProductMark } from "@/components/ProductMark"
import { ScopeChip } from "@/components/ScopeChip"
import { Skeleton } from "@/components/ui/skeleton"
import { change, rate, type Home } from "@/features/overview/data"
import { useHome } from "@/features/overview/queries"
import { periodTitle, SummaryTop } from "@/features/reports/SummaryTop"
import { formatSpan } from "@/lib/format"
import { productOf, useProduct, useProducts, type Product } from "@/lib/products"
import { isSupport } from "@/lib/workspace"

type Row = { product: Product; visitors?: number; home?: Home["products"][number] }

function Headline({ home }: { home: Home }) {
  const { t, i18n } = useLingui()
  const number = new Intl.NumberFormat(i18n.locale)
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric", timeZone: "UTC" })
  const properties = home.analytics?.properties ?? []
  const visits = (properties[0]?.days ?? []).map((d, i) => ({
    at: d.day,
    n: properties.reduce((sum, p) => sum + (p.days[i]?.visitors ?? 0), 0),
  }))
  const counted = visits.some((d) => d.n > 0)
  const rows = counted ? visits : home.activity.days.map((d) => ({ at: d.day, n: d.conversations }))
  const total = rows.reduce((sum, d) => sum + d.n, 0)
  const name = counted ? t`Visitors` : t`New conversations`
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">
          {counted ? <Trans>Visitors, last 7 days</Trans> : <Trans>New conversations, last 7 days</Trans>}
        </span>
        <span className="flex items-baseline gap-3">
          <span className="text-4xl font-medium tracking-tight tabular-nums">{number.format(total)}</span>
          {!counted && (
            <Change
              value={Math.round((change(total, home.activity.previous.conversations) ?? 0) * 100) / 100}
              title={t`Includes today so far; the days it is compared with are whole`}
            />
          )}
        </span>
      </div>
      <ChartBlock
        title={counted ? t`Visitors a day` : t`New conversations by day`}
        rows={rows}
        partial={rows.at(-1)?.at}
        series={[{ key: "n", label: name, color: "var(--chart-1)" }]}
        name={(at) => day.format(new Date(`${at.slice(0, 10)}T00:00:00Z`))}
        format={(v) => number.format(v)}
      />
    </section>
  )
}

export function SummaryPage() {
  const { t, i18n } = useLingui()
  const { id: productId } = useProduct()
  const products = useProducts()
  const home = useHome(productId, 7)
  const properties = home.data?.analytics?.properties
  const rows: Row[] = (products ?? [])
    .filter((p) => (productId ? p.id === productId : isSupport(p.inbox)))
    .map((product) => {
      const sites = (properties ?? []).filter((x) => productOf(products, x.inbox_id ?? null)?.id === product.id)
      return {
        product,
        visitors: sites.length > 0 ? sites.flatMap((x) => x.days).reduce((n, d) => n + d.visitors, 0) : undefined,
        home: home.data?.products.find((x) => x.inbox_id === product.id),
      }
    })
  const number = new Intl.NumberFormat(i18n.locale)
  const percent = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const link = (row: Row, to: string, value: string | undefined) =>
    value !== undefined && (
      <Link
        to={`${to}&product=${encodeURIComponent(row.product.id)}`}
        className="underline-offset-4 hover:underline focus-visible:underline"
      >
        {value}
      </Link>
    )
  const columns: Column<Row>[] = [
    {
      key: "product",
      head: t`Product`,
      text: true,
      cell: ({ product: { id, inbox } }) => (
        <Link to={`/products/${id}`} className="flex items-center gap-2 font-medium hover:underline">
          <ProductMark inbox={inbox} size="sm" />
          <span className="truncate">{inbox.name}</span>
        </Link>
      ),
    },
    {
      key: "visitors",
      head: t`Visitors`,
      help: t`Each day’s visitors added up`,
      cell: (r) => link(r, "/analytics?period=7d", r.visitors === undefined ? undefined : number.format(r.visitors)),
    },
    {
      key: "new",
      head: t`New conversations`,
      from: "sm",
      cell: (r) => link(r, "/reports?range=7d", r.home && number.format(r.home.conversations)),
    },
    {
      key: "reply",
      head: t`First reply`,
      cell: (r) => {
        const seconds = r.home?.median_first_reply_seconds
        return link(
          r,
          "/reports?range=7d&chart=first",
          seconds === undefined ? undefined : formatSpan(seconds, i18n.locale)
        )
      },
    },
    {
      key: "happy",
      head: t`Satisfied`,
      from: "sm",
      cell: (r) => {
        const good = r.home && rate(r.home)
        return link(r, "/reports/ratings?range=7d", good === undefined ? undefined : percent.format(good))
      },
    },
  ]
  return (
    <Page title={t`Reports`} heading={home.data && periodTitle(home.data, i18n.locale)} tabs={<PlaceTabs />}>
      <ScopeChip />
      <ErrorAlert error={!home.data && home.error} onRetry={() => void home.refetch()} />
      {products?.length === 0 ? (
        <EmptyPage icon={<PackageIcon />} title={<Trans>No products yet</Trans>} />
      ) : (
        <>
          {home.data && (
            <SummaryTop
              home={home.data}
              visitors={
                properties?.length ? properties.flatMap((x) => x.days).reduce((n, d) => n + d.visitors, 0) : undefined
              }
            />
          )}
          {home.data ? <Headline home={home.data} /> : home.isPending && <Skeleton className="h-80 w-full" />}
          <DataTable
            label={t`Products`}
            loading={!products || home.isPending}
            rows={rows}
            rowKey={(r) => r.product.id}
            columns={columns}
          />
        </>
      )}
    </Page>
  )
}
