import "@/features/reports/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { Suspense, useState } from "react"
import { Navigate, useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useReportPeriod, type ReportPeriod } from "@/features/reports/period"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useReport } from "@/features/reports/data"
import { HoursCard } from "@/features/reports/HoursCard"
import { ReportChips, ReportFilterFields, ReportPeriodPicker } from "@/features/reports/ReportFilters"
import { PeriodLine, ProductPick, ReportPage } from "@/features/reports/ReportPage"
import { SupportOverview } from "@/features/reports/SupportOverview"
import { SUPPORT_TABS, useSupportPages, useSupportTitles, type SupportTab } from "@/features/reports/SupportTabs"
import { TargetsCard } from "@/features/reports/targets/TargetsCard"
import { WhyFirstReply } from "@/features/reports/WhyFirstReply"
import { useQueryString } from "@/hooks/use-query"
import { address } from "@/lib/address"
import { lazy } from "@/lib/lazy"

const SlaReport = lazy(() => import("@/features/reports/sla/SlaReport").then((m) => ({ default: m.SlaReport })))
const TeamReport = lazy(() => import("@/features/reports/team/TeamReport").then((m) => ({ default: m.TeamReport })))
const Satisfaction = lazy(() =>
  import("@/features/reports/ratings/Satisfaction").then((m) => ({ default: m.Satisfaction }))
)
const AiReport = lazy(() => import("@/features/reports/ai/AiReport").then((m) => ({ default: m.AiReport })))
const SlaAside = lazy(() => import("@/features/reports/sla/SlaAside").then((m) => ({ default: m.SlaAside })))
const RatingsAside = lazy(() =>
  import("@/features/reports/ratings/RatingsAside").then((m) => ({ default: m.RatingsAside }))
)

function Body({ tab, period }: { tab: SupportTab; period: ReportPeriod }) {
  const { t } = useLingui()
  if (!period.valid)
    return <ErrorAlert error={t`The end must not be before the start, and the range can be at most 13 months.`} />
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      {tab === "overview" ? (
        <SupportOverview period={period} />
      ) : tab === "sla" ? (
        <SlaReport period={period} />
      ) : tab === "team" ? (
        <TeamReport period={period} />
      ) : tab === "ratings" ? (
        <Satisfaction period={period} />
      ) : (
        <AiReport period={period} />
      )}
    </Suspense>
  )
}

function MoreFigures({ period }: { period: ReportPeriod }) {
  const data = useReport(period.query, period.valid).data
  return (
    <div className="flex flex-col gap-4">
      <TargetsCard targets={data?.targets} totals={data?.totals} product={period.product} />
      {period.preset !== "today" && <WhyFirstReply period={period} />}
      <HoursCard period={period} />
    </div>
  )
}

function Menu({ tab, period }: { tab: SupportTab; period: ReportPeriod }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const pages = useSupportPages(tab)
  const [open, setOpen] = useState<"filter" | "more">()
  const close = () => setOpen(undefined)
  return (
    <>
      <ActionMenu
        keys
        groups={[
          pages.map((p) => ({ id: `reports-${p.key}`, label: p.label, run: () => void navigate(p.to) })),
          [
            ...(tab !== "ai" ? [{ id: "reports-filter", label: t`Filter`, run: () => setOpen("filter") }] : []),
            ...(tab === "overview"
              ? [{ id: "reports-more", label: t`Targets, first reply and busy hours`, run: () => setOpen("more") }]
              : []),
          ],
        ]}
      />
      {open === "filter" && (
        <PanelDialog title={<Trans>Filter</Trans>} onClose={close} className="sm:max-w-[560px]">
          <div className="flex flex-col gap-4">
            <ProductPick />
            <ReportFilterFields period={period} split={tab === "overview"} />
          </div>
        </PanelDialog>
      )}
      {open === "more" && (
        <PanelDialog
          title={<Trans>Targets, first reply and busy hours</Trans>}
          onClose={close}
          className="sm:max-w-[640px]"
        >
          <MoreFigures period={period} />
        </PanelDialog>
      )}
    </>
  )
}

export function SupportPage() {
  const { t } = useLingui()
  const titles = useSupportTitles()
  const part = useRoute("reports-part").params.part?.join("/") ?? ""
  const search = useQueryString()
  const period = useReportPeriod()
  if (part === "members") return <Navigate to={`/reports/team${search}`} replace />
  const tab = part === "" ? "overview" : SUPPORT_TABS.find((x) => x === part)
  if (!tab || part === "overview") {
    const query = new URLSearchParams(search)
    if (part === "today" && !query.has("range")) query.set("range", "today")
    return <Navigate to={address("/reports", query)} replace />
  }
  const aside =
    tab === "sla" ? (
      <Suspense fallback={null}>
        <SlaAside period={period} />
      </Suspense>
    ) : tab === "ratings" ? (
      <Suspense fallback={null}>
        <RatingsAside period={period} />
      </Suspense>
    ) : undefined
  return (
    <ReportPage
      title={tab === "overview" ? t`Support` : titles[tab]}
      meta={period.valid && <PeriodLine range={period.range} today={period.today} />}
      actions={
        <>
          <ReportPeriodPicker period={period} />
          <Menu tab={tab} period={period} />
        </>
      }
      aside={aside}
    >
      {tab !== "ai" && <ReportChips period={period} />}
      <Body tab={tab} period={period} />
    </ReportPage>
  )
}
