import { useInfiniteQuery, useQuery } from "@tanstack/react-query"

import { api, unwrap, type DocsPageSort } from "@/lib/api"
import { keys, type DocsDays } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type DocsScope = { inboxId: string; site: string; days: DocsDays }

export function useDocsPages({ inboxId, site, days }: DocsScope, sort: DocsPageSort) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.docsPages(ws, inboxId, site, days, sort),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/docs/pages", {
          params: {
            query: {
              inbox_id: inboxId || undefined,
              site: site || undefined,
              days,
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

export function useDocsSummary({ inboxId, site, days }: DocsScope) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.docsSummary(ws, inboxId, site, days),
    queryFn: () =>
      unwrap(
        api.GET("/v1/docs/summary", {
          params: { query: { inbox_id: inboxId || undefined, site: site || undefined, days } },
        })
      ),
  })
}

export function useDocPage({ inboxId, site, days }: DocsScope, page: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.docsPage(ws, inboxId, page, site, days),
    queryFn: () =>
      unwrap(
        api.GET("/v1/docs/page", { params: { query: { inbox_id: inboxId, page, site: site || undefined, days } } })
      ),
    enabled: !!inboxId && !!page,
  })
}

export function useDocsSites(inboxId: string, days: DocsDays) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.docsSites(ws, inboxId, days),
    queryFn: () =>
      unwrap(api.GET("/v1/docs/sites", { params: { query: { inbox_id: inboxId || undefined, days } } })).then(
        (r) => r.items
      ),
  })
}
