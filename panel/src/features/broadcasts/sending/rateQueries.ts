import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"

import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { api, unwrap, type SuppressionReason } from "@/lib/api"

export function useWorkspaceRates() {
  const { workspaceId: ws, canManage } = useSession()
  return useQuery({
    queryKey: keys.broadcastRates(ws),
    queryFn: () => unwrap(api.GET("/v1/workspace/broadcast-rates")),
    enabled: canManage,
    staleTime: 60_000,
  })
}

export function useSuppressions(reason: SuppressionReason | "", q: string, listId = "") {
  const { workspaceId: ws } = useSession()
  const search = q.length >= 3 ? q : ""
  return useInfiniteQuery({
    queryKey: keys.suppressions(ws, listId, reason, search),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/suppressions", {
          params: {
            query: {
              reason: reason || undefined,
              list_id: listId || undefined,
              q: search || undefined,
              cursor: pageParam,
              limit: 25,
            },
          },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  })
}
