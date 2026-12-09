import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"

export type FeedEvent = components["schemas"]["FeedEvent"]
export type FeedItem = components["schemas"]["FeedItem"]
export type FeedState = components["schemas"]["FeedState"]

export const FRESH = 60_000

export type FeedFilter = { events: FeedEvent[]; unread: boolean; state: FeedState; product: string }

export function useFeed({ events, unread, state, product }: FeedFilter) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: [...keys.feed(ws), "list", events, unread, state, product],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/me/feed", {
          params: {
            query: {
              event: events.length ? events : undefined,
              unread: unread || undefined,
              state: state === "inbox" ? undefined : state,
              product_inbox_id: product || undefined,
              cursor: pageParam,
              limit: 50,
            },
          },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    refetchInterval: FRESH,
  })
}

export function useFeedUnread() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.feed(ws), "unread"],
    queryFn: () => unwrap(api.GET("/v1/me/feed", { params: { query: { unread: true, limit: 1 } } })),
    select: (page) => page.unread,
    refetchInterval: FRESH,
  })
}

export function useMarkFeedRead() {
  const { workspaceId: ws } = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: components["schemas"]["FeedReadRequest"]) => unwrap(api.POST("/v1/me/feed/read", { body })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.feed(ws) }),
  })
}
