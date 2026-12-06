import { useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"
import { Navigate, useLocation, useNavigate, useParams } from "react-router"

import { PlaceTabs } from "@/app/PlaceTabs"
import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { Page } from "@/components/Page"
import { downloadReport } from "@/features/reports/data"
import { groupOf } from "@/features/reports/GroupTable"
import { Members } from "@/features/reports/Members"
import { useReportPeriod } from "@/features/reports/period"
import { Ratings } from "@/features/reports/Ratings"
import { ReportChips, ReportFilter, ReportPeriodPicker } from "@/features/reports/ReportFilters"
import { SupportOverview } from "@/features/reports/SupportOverview"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

const TABS = ["overview", "ratings", "members"] as const

export function SupportPage() {
  const { t } = useLingui()
  const part = useParams()["*"] ?? ""
  const { search } = useLocation()
  const navigate = useNavigate()
  const errorText = useErrorText()
  const period = useReportPeriod()
  const tab = part === "" ? "overview" : TABS.find((x) => x === part)
  const save = useMutation({
    mutationFn: () => downloadReport({ ...period.query, group_by: tab === "members" ? "member" : groupOf(period) }),
    onError: (e) => toast(errorText(e)),
  })
  if (!tab || part === "overview") {
    const query = new URLSearchParams(search)
    if (part === "today" && !query.has("range")) query.set("range", "today")
    return <Navigate to={`/reports?${query.toString()}`} replace />
  }
  const names = { overview: t`Overview`, ratings: t`Ratings`, members: t`Members` }
  return (
    <Page
      title={t`Reports`}
      tabs={<PlaceTabs />}
      actions={
        <IconButton label={t`Download CSV`} disabled={!period.valid || save.isPending} onClick={() => save.mutate()}>
          <DownloadIcon />
        </IconButton>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Choices
          label={t`Support`}
          value={tab}
          options={TABS.map((x) => [x, names[x]] as const)}
          onChange={(x) => void navigate(`/reports${x === "overview" ? "" : `/${x}`}${search}`)}
        />
        <ReportPeriodPicker period={period} />
        <ReportFilter period={period} split={tab === "overview"} />
      </div>
      <ReportChips period={period} />
      {!period.valid ? (
        <ErrorAlert error={t`The end must not be before the start, and the range can be at most 13 months.`} />
      ) : tab === "overview" ? (
        <SupportOverview period={period} />
      ) : tab === "ratings" ? (
        <Ratings period={period} />
      ) : (
        <Members period={period} />
      )}
    </Page>
  )
}
