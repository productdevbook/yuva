import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "react-router"

import { ErrorLine, InboxMark } from "@/components/common"
import { DataTable, type DataColumn } from "@/components/common/DataTable"
import { EmptyView } from "@/components/common/EmptyView"
import { productColor } from "@/components/common/productColor"
import { formatDuration } from "@/components/common/text"
import { PlaceBody, PlaceFrame } from "@/components/shell/PlaceFrame"
import { addDays, dayKey, share, useProductReports } from "@/features/reports/data"
import { useHome } from "@/features/setup/queries"
import { useNow } from "@/hooks/use-now"
import { productOf, useProduct, useProducts, type Product } from "@/lib/products"
import { isSupport } from "@/lib/workspace"

type Figures = { conversations: number; good: number; bad: number }
type Row = { product: Product; visitors?: number; figures?: Figures; firstReply?: number }

export function InsightsPage() {
  const { t, i18n } = useLingui()
  const { id: productId } = useProduct()
  const products = useProducts()
  const today = dayKey(new Date(useNow(60_000)))
  const home = useHome(true, 7, productId)
  const properties = home.data?.analytics?.properties
  const shown = (products ?? []).filter((p) => (productId ? p.id === productId : isSupport(p.inbox)))
  const reports = useProductReports(
    shown.map((p) => p.id),
    { from: addDays(today, -6), to: today, granularity: "day", metrics: ["first_reply"] }
  )
  const rows: Row[] = shown.map((product, i) => {
    const sites = (properties ?? []).filter((x) => productOf(products, x.inbox_id ?? null)?.id === product.id)
    return {
      product,
      visitors: sites.length > 0 ? sites.flatMap((x) => x.days).reduce((sum, d) => sum + d.visitors, 0) : undefined,
      figures: productId ? home.data?.activity : home.data?.products.find((x) => x.inbox_id === product.id),
      firstReply: reports[i]?.data?.totals.first_reply_median_seconds,
    }
  })
  const fmt = new Intl.NumberFormat(i18n.locale)
  const pct = new Intl.NumberFormat(i18n.locale, { style: "percent", maximumFractionDigits: 0 })
  const none = <span className="text-faint">{t`None`}</span>
  const cell = (row: Row, to: string, value: string | undefined) =>
    value === undefined ? (
      none
    ) : (
      <Link
        to={`${to}${to.includes("?") ? "&" : "?"}product=${row.product.id}`}
        className="underline-offset-4 hover:underline"
      >
        {value}
      </Link>
    )
  const columns: DataColumn<Row>[] = [
    {
      key: "product",
      header: <Trans>Product</Trans>,
      cell: ({ product: { inbox } }) => (
        <span className="flex min-w-0 items-center gap-2">
          <InboxMark name={inbox.name} color={productColor(inbox)} className="size-4 text-nano" />
          <span className="truncate font-medium">{inbox.name}</span>
        </span>
      ),
    },
    ...(properties
      ? [
          {
            key: "visitors",
            header: <Trans>Visitors</Trans>,
            title: t`Each day’s visitors added up`,
            cell: (r: Row) => cell(r, "/analytics", r.visitors === undefined ? undefined : fmt.format(r.visitors)),
          },
        ]
      : []),
    {
      key: "opened",
      header: <Trans>New conversations</Trans>,
      width: 160,
      cell: (r) => cell(r, "/reports/trends?range=7d", r.figures && fmt.format(r.figures.conversations)),
    },
    {
      key: "first-reply",
      header: <Trans>First reply</Trans>,
      cell: (r) =>
        cell(
          r,
          "/reports/today?range=7d",
          r.firstReply === undefined ? undefined : formatDuration(r.firstReply, i18n.locale)
        ),
    },
    {
      key: "rating",
      header: <Trans>Satisfied</Trans>,
      cell: (r) => {
        const good = r.figures && share(r.figures.good, r.figures.bad)
        return cell(r, "/reports/ratings?range=7d", good === undefined ? undefined : pct.format(good))
      },
    },
  ]
  const loading = !products || home.isPending || home.isPlaceholderData || reports.some((r) => r.isPending)
  return (
    <PlaceFrame title={t`Overview`} testId="insights" headTestId="insights-head">
      <PlaceBody>
        <ErrorLine error={home.error ?? reports.find((r) => r.error)?.error} />
        {!loading && rows.length === 0 ? (
          <EmptyView testId="insights-empty" title={<Trans>No products yet</Trans>} />
        ) : (
          <>
            <p className="m-0 text-small text-muted-foreground">
              <Trans>Last 7 days</Trans>
            </p>
            <DataTable
              look="ruled"
              stack
              label={t`Products`}
              rows={rows}
              rowKey={(r) => r.product.id}
              columns={columns}
              loading={loading}
              testId="insights-products"
              rowTestId="insights-product"
            />
          </>
        )}
      </PlaceBody>
    </PlaceFrame>
  )
}
