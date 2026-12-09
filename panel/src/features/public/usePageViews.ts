import { useQueries } from "@tanstack/react-query"

import { api, unwrap, type AnalyticsResult } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function usePageViews(propertyIds: (string | undefined)[], days: 7 | 30 | 90 = 30): number | undefined {
  const { workspaceId: ws } = useSession()
  const ids = [...new Set(propertyIds.filter((id): id is string => !!id))]
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: [...keys.analyticsData(ws, id), "page-views", days],
      queryFn: () =>
        unwrap(
          api.POST("/v1/analytics/properties/{propertyId}/query", {
            params: { path: { propertyId: id } },
            body: { insights: false, limit: 1, metrics: ["pageviews"], range: { period: `${days}d` } },
          })
        ) as Promise<AnalyticsResult>,
      retry: false,
      staleTime: 60_000,
    })),
    combine: (rs) => {
      const done = rs.filter((r) => r.data)
      return done.length === 0 ? undefined : done.reduce((n, r) => n + (r.data?.totals.pageviews ?? 0), 0)
    },
  })
}
