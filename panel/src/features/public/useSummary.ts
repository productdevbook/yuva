import { useQueries } from "@tanstack/react-query"

import { useAllEntries } from "@/features/changelog/queries"
import { usePublicPages } from "@/features/public/usePublicPages"
import { api, unwrap, type HelpCenter, type HelpReport, type StatusIncident, type StatusPage } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type Reports = Map<string, HelpReport>

export function useHelpReports(centers: HelpCenter[], days: 7 | 30 | 90 = 30): Reports {
  const { workspaceId: ws } = useSession()
  return useQueries({
    queries: centers.map((c) => ({
      queryKey: keys.helpReport(ws, c.id, days),
      queryFn: () =>
        unwrap(
          api.GET("/v1/help-centers/{centerId}/report", { params: { path: { centerId: c.id }, query: { days } } })
        ),
    })),
    combine: (rs) => new Map(rs.flatMap((r, i) => (r.data ? [[centers[i].id, r.data] as const] : []))),
  })
}

export function useOpenIncidentsOf(pages: StatusPage[]) {
  const { workspaceId: ws } = useSession()
  return useQueries({
    queries: pages.map((p) => ({
      queryKey: keys.statusIncidents(ws, p.id, true),
      queryFn: () =>
        unwrap(
          api.GET("/v1/status-pages/{pageId}/incidents", {
            params: { path: { pageId: p.id }, query: { open: true, limit: 50 } },
          })
        ),
    })),
    combine: (rs) =>
      rs.flatMap((r, i) =>
        (r.data?.items ?? []).map((incident): { page: StatusPage; incident: StatusIncident } => ({
          page: pages[i],
          incident,
        }))
      ),
  })
}

export function useSummary() {
  const all = usePublicPages()
  const centers = all.items.flatMap((i) => (i.kind === "help" ? [i.page] : []))
  const statusPages = all.items.flatMap((i) => (i.kind === "status" ? [i.page] : []))
  const changelogs = all.items.flatMap((i) => (i.kind === "updates" ? [i.page] : []))
  const reports = useHelpReports(centers)
  const incidents = useOpenIncidentsOf(statusPages)
  const failed = useAllEntries(
    changelogs.map((c) => c.id),
    { state: "draft" }
  ).data.filter((e) => e.schedule_failed)
  return { ...all, centers, reports, incidents, failed }
}
