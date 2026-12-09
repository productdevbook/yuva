import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"

export type FeedEvent = components["schemas"]["FeedEvent"]
type ApiFeedItem = components["schemas"]["FeedItem"]
export type FeedItem = ApiFeedItem & { conversation: NonNullable<ApiFeedItem["conversation"]> }

const withConversation = (page: components["schemas"]["FeedPage"]) => ({
  ...page,
  items: page.items.filter((i): i is FeedItem => !!i.conversation),
})

const FRESH = 60_000

export function useFeed(events: FeedEvent[], unread: boolean) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: [...keys.feed(ws), "list", events, unread],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/me/feed", {
          params: {
            query: {
              event: events.length ? events : undefined,
              unread: unread || undefined,
              cursor: pageParam,
              limit: 50,
            },
          },
        })
      ).then(withConversation),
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

export function useFeedUnreadItems() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.feed(ws), "unread-items"],
    queryFn: () =>
      unwrap(api.GET("/v1/me/feed", { params: { query: { unread: true, limit: 100 } } })).then(withConversation),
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
