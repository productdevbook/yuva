import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useLocation } from "react-router"

import { addressState } from "@/hooks/use-address-state"
import { api, unwrap, type DocsPageSort } from "@/lib/api"
import { keys, type DocsDays } from "@/lib/keys"
import { useSession } from "@/lib/session"

export const WINDOWS: DocsDays[] = [7, 30, 90]

export const SORTS: DocsPageSort[] = ["activity", "helpful", "up", "down"]

export const useDocsDays = addressState<DocsDays>("days", 30, WINDOWS)
export const useDocsSort = addressState<DocsPageSort>("sort", "activity", SORTS)
export const useDocsSite = addressState<string>("site", "")

const KEPT = ["days", "sort", "site", "view", "order"]

export function useDocsHref() {
  const { search } = useLocation()
  return (to: string) => {
    const [path, own] = to.split("?")
    const next = new URLSearchParams(own)
    const current = new URLSearchParams(search)
    for (const key of KEPT) {
      const value = current.get(key)
      if (value && !next.has(key)) next.set(key, value)
    }
    return next.size > 0 ? `${path}?${next}` : path
  }
}

export function docsPageLink(inboxId: string, page: string) {
  return `/docs/page?${new URLSearchParams({ inbox: inboxId, url: page })}`
}

export function useDocsPages(inboxId: string, site: string, d: DocsDays, sort: DocsPageSort) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.docsPages(ws, inboxId, site, d, sort),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/docs/pages", {
          params: {
            query: {
              inbox_id: inboxId || undefined,
              site: site || undefined,
              days: d,
              sort,
              cursor: pageParam,
              limit: 100,
            },
          },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useDocsSummary(inboxId: string, site: string, d: DocsDays) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.docsSummary(ws, inboxId, site, d),
    queryFn: () =>
      unwrap(
        api.GET("/v1/docs/summary", {
          params: { query: { inbox_id: inboxId || undefined, site: site || undefined, days: d } },
        })
      ),
  })
}

export function useDocsPage(inboxId: string, page: string, site: string, d: DocsDays) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.docsPage(ws, inboxId, page, site, d),
    queryFn: () =>
      unwrap(
        api.GET("/v1/docs/page", { params: { query: { inbox_id: inboxId, page, site: site || undefined, days: d } } })
      ),
    enabled: !!inboxId && !!page,
  })
}

export function useDocsSites(inboxId: string, d: DocsDays) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.docsSites(ws, inboxId, d),
    queryFn: () =>
      unwrap(api.GET("/v1/docs/sites", { params: { query: { inbox_id: inboxId || undefined, days: d } } })),
  })
}
