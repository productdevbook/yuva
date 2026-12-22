import "@/features/reports/i18n"

import { useLingui } from "@lingui/react/macro"
import { Suspense } from "react"
import { Navigate, useRoute } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Skeleton } from "@/components/ui/skeleton"
import { useReportPeriod, type ReportPeriod } from "@/features/reports/period"
import { ReportChips, ReportFilter, ReportPeriodPicker } from "@/features/reports/ReportFilters"
import { Compared, ProductPick, ReportPage } from "@/features/reports/ReportPage"
import { SupportOverview } from "@/features/reports/SupportOverview"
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

const TABS = ["overview", "sla", "team", "ratings", "ai"] as const
type Tab = (typeof TABS)[number]

function Body({ tab, period }: { tab: Tab; period: ReportPeriod }) {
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

export function SupportPage() {
  const { t } = useLingui()
  const part = useRoute("reports-part").params.part?.join("/") ?? ""
  const search = useQueryString()
  const period = useReportPeriod()
  if (part === "members") return <Navigate to={`/reports/team${search}`} replace />
  const tab = part === "" ? "overview" : TABS.find((x) => x === part)
  if (!tab || part === "overview") {
    const query = new URLSearchParams(search)
    if (part === "today" && !query.has("range")) query.set("range", "today")
    return <Navigate to={address("/reports", query)} replace />
  }
  const titles: Record<Tab, string> = {
    overview: t`Support`,
    sla: t`Response times`,
    team: t`Team performance`,
    ratings: t`Satisfaction`,
    ai: t`AI agent`,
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
      title={titles[tab]}
      meta={period.valid && <Compared range={period.range} previous={tab === "ai" ? undefined : period.previous} />}
      actions={
        <>
          <ReportPeriodPicker period={period} />
          <ProductPick />
          {tab !== "ai" && <ReportFilter period={period} split={tab === "overview"} />}
        </>
      }
      aside={aside}
    >
      {tab !== "ai" && <ReportChips period={period} />}
      <Body tab={tab} period={period} />
    </ReportPage>
  )
}
