import "@/features/analytics/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { ChartLineIcon, HeadsetIcon, PackageIcon } from "lucide-react"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { PanelDialog } from "@/components/PanelDialog"
import { scoped } from "@/app/places"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useReportPeriod } from "@/features/reports/period"
import { ReportPeriodPicker } from "@/features/reports/ReportFilters"
import { PeriodLine, ProductPick, ReportPage } from "@/features/reports/ReportPage"
import { Changes } from "@/features/reports/summary/Changes"
import { useSummary } from "@/features/reports/summary/data"
import { SummaryFigures } from "@/features/reports/summary/Figures"
import { ProductsTable } from "@/features/reports/summary/ProductsTable"
import { SummaryAside } from "@/features/reports/summary/SummaryAside"
import { useProducts } from "@/lib/products"

export function SummaryPage() {
  const { t } = useLingui()
  const period = useReportPeriod("7d")
  const products = useProducts()
  const s = useSummary(period)
  const [open, setOpen] = useState<"period" | "changes" | "notes">()
  const close = () => setOpen(undefined)
  const ready = products?.length !== 0 && period.valid
  return (
    <ReportPage
      title={t`Summary`}
      meta={period.valid && <PeriodLine range={period.range} today={period.today} />}
      actions={
        <>
          <LinkButton variant="outline" to={scoped("/reports", period.product)}>
            <HeadsetIcon aria-hidden className="y-i" size={16} />
            <Trans>Support report</Trans>
          </LinkButton>
          <LinkButton variant="outline" to={scoped("/analytics", period.product)}>
            <ChartLineIcon aria-hidden className="y-i" size={16} />
            <Trans>Visitors</Trans>
          </LinkButton>
          <ActionMenu
            keys
            groups={[
              [{ id: "summary-period", label: t`Period and product`, run: () => setOpen("period") }],
              ready
                ? [
                    { id: "summary-changes", label: t`What changed`, run: () => setOpen("changes") },
                    { id: "summary-notes", label: t`Alerts and notes`, run: () => setOpen("notes") },
                  ]
                : [],
            ]}
          />
        </>
      }
    >
      {!period.valid ? (
        <ErrorAlert error={t`The end must not be before the start, and the range can be at most 13 months.`} />
      ) : products?.length === 0 ? (
        <EmptyPage icon={<PackageIcon />} title={<Trans>No products yet</Trans>} />
      ) : (
        <>
          <ErrorAlert error={!s.now && s.report.error} onRetry={() => void s.report.refetch()} />
          <SummaryFigures s={s} period={period} />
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
      {open === "period" && (
        <PanelDialog title={<Trans>Period and product</Trans>} onClose={close} className="sm:max-w-[560px]">
          <div className="flex flex-col items-start gap-4">
            <ReportPeriodPicker period={period} />
            <ProductPick />
          </div>
        </PanelDialog>
      )}
      {open === "changes" && ready && (
        <PanelDialog title={<Trans>What changed</Trans>} onClose={close} className="sm:max-w-[640px]">
          <Changes s={s} period={period} />
        </PanelDialog>
      )}
      {open === "notes" && ready && (
        <PanelDialog title={<Trans>Alerts and notes</Trans>} onClose={close} className="sm:max-w-[560px]">
          <div className="flex flex-col gap-5">
            <SummaryAside s={s} period={period} />
          </div>
        </PanelDialog>
      )}
    </ReportPage>
  )
}
