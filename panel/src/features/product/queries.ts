import { useQuery } from "@tanstack/react-query"

import { useAnalytics } from "@/features/analytics/queries"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useHelpCenterOf(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpCenters(ws),
    queryFn: () => unwrap(api.GET("/v1/help-centers")).then((r) => r.items),
    select: (items) => items.find((h) => h.inbox_id === inboxId) ?? null,
  })
}

export function useLastUpdateOf(inboxId: string) {
  const { workspaceId: ws } = useSession()
  const changelog = useQuery({
    queryKey: keys.changelogs(ws),
    queryFn: () => unwrap(api.GET("/v1/changelogs")).then((r) => r.items),
    select: (items) => items.find((c) => c.inbox_id === inboxId) ?? null,
  })
  const id = changelog.data?.id ?? ""
  const entry = useQuery({
    queryKey: [...keys.changelogs(ws), id, "last"],
    queryFn: () =>
      unwrap(
        api.GET("/v1/changelogs/{changelogId}/entries", {
          params: { path: { changelogId: id }, query: { state: "published", limit: 1 } },
        })
      ).then((r) => r.items[0] ?? null),
    enabled: !!id,
  })
  return { changelog: changelog.data, entry: entry.data }
}

export function useNewsletterOf(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.lists(ws), "product", inboxId],
    queryFn: () =>
      unwrap(api.GET("/v1/lists", { params: { query: { inbox_id: inboxId, kind: "list", limit: 100 } } })).then(
        (r) => r.items.toSorted((a, b) => b.counts.subscribed - a.counts.subscribed)[0] ?? null
      ),
  })
}

export function useStatusPageOf(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.statusPages(ws, inboxId),
    queryFn: () =>
      unwrap(api.GET("/v1/status-pages", { params: { query: { inbox_id: inboxId } } })).then((r) => r.items),
    select: (items) => items[0] ?? null,
  })
}

const RANGE = { period: "7d" } as const

export function useVisitorsOf(inboxId: string) {
  const list = useAnalyticsProperties()
  const own = list.data?.items.filter((p) => p.inbox_id === inboxId) ?? []
  const property = own.toSorted((a, b) => b.visitors_today - a.visitors_today)[0]
  const id = property?.first_event_at ? property.id : ""
  return {
    missing: list.isSuccess && own.length === 0,
    many: own.length > 1,
    property,
    days: useAnalytics(id, {
      metrics: ["visitors"],
      dimensions: ["time:day"],
      range: RANGE,
      compare: { with: "previous" },
      insights: false,
    }),
    sources: useAnalytics(id, {
      metrics: ["visitors"],
      dimensions: ["source"],
      range: RANGE,
      limit: 5,
      insights: false,
    }),
  }
}
