import "@/features/analytics/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { PackageIcon } from "lucide-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { useReportPeriod } from "@/features/reports/period"
import { ReportPeriodPicker } from "@/features/reports/ReportFilters"
import { Compared, ProductPick, ReportPage } from "@/features/reports/ReportPage"
import { Changes } from "@/features/reports/summary/Changes"
import { useSummary } from "@/features/reports/summary/data"
import { ProductsTable } from "@/features/reports/summary/ProductsTable"
import { SummaryAside } from "@/features/reports/summary/SummaryAside"
import { Lead, Tiles } from "@/features/reports/summary/Tiles"
import { useProducts } from "@/lib/products"

export function SummaryPage() {
  const { t } = useLingui()
  const period = useReportPeriod("7d")
  const products = useProducts()
  const s = useSummary(period)
  return (
    <ReportPage
      title={t`Summary`}
      meta={period.valid && <Compared range={period.range} previous={period.previous} />}
      actions={
        <>
          <ReportPeriodPicker period={period} />
          <ProductPick />
        </>
      }
      aside={products?.length !== 0 && period.valid && <SummaryAside s={s} period={period} />}
    >
      {!period.valid ? (
        <ErrorAlert error={t`The end must not be before the start, and the range can be at most 13 months.`} />
      ) : products?.length === 0 ? (
        <EmptyPage icon={<PackageIcon />} title={<Trans>No products yet</Trans>} />
      ) : (
        <>
          <ErrorAlert error={!s.now && s.report.error} onRetry={() => void s.report.refetch()} />
          <Lead s={s} />
          <Tiles s={s} />
          <Changes s={s} period={period} />
          <ProductsTable
            s={s}
            query={new URLSearchParams(
              period.preset === "custom"
                ? { range: "custom", from: period.range.from, to: period.range.to }
                : { range: period.preset }
            ).toString()}
          />
        </>
      )}
    </ReportPage>
  )
}
