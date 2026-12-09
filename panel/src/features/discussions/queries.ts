import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type Discussion, type DiscussionBulkChange, type DiscussionDetail } from "@/lib/api"
import { keys, type DiscussionFilters, type QueueFilters } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useDiscussions(f: DiscussionFilters, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.discussionList(ws, f),
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/discussions", { params: { query: { ...f, cursor: pageParam, limit: 50 } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled,
  })
}

export function useDiscussion(id: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.discussion(ws, id),
    queryFn: () => unwrap(api.GET("/v1/discussions/{discussionId}", { params: { path: { discussionId: id } } })),
    enabled: !!id,
  })
}

export function useQueue(f: QueueFilters, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.discussionQueue(ws, f),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/discussion-posts", {
          params: { query: { state: "pending", ...f, cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled,
  })
}

function useRefresh() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return (thread?: Discussion) => {
    if (thread)
      qc.setQueryData<DiscussionDetail>(keys.discussion(ws, thread.id), (old) => old && { ...old, discussion: thread })
    void qc.invalidateQueries({ queryKey: keys.discussions(ws) })
    void qc.invalidateQueries({ queryKey: keys.docs(ws) })
    void qc.invalidateQueries({ queryKey: keys.roadmap(ws) })
  }
}

export function useUpdateDiscussion(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: { title?: string; locked?: boolean; assignee_id?: string | null }) =>
      unwrap(api.PATCH("/v1/discussions/{discussionId}", { params: { path: { discussionId: id } }, body })),
    onSuccess: (d) => refresh(d),
  })
}

export function useAnswer(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (postId: string | null) =>
      postId
        ? unwrap(
            api.PUT("/v1/discussions/{discussionId}/answer", {
              params: { path: { discussionId: id } },
              body: { post_id: postId },
            })
          )
        : unwrap(api.DELETE("/v1/discussions/{discussionId}/answer", { params: { path: { discussionId: id } } })),
    onSuccess: (d) => refresh(d),
  })
}

export function useReply(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: { body: string; parent_post_id?: string }) =>
      unwrap(api.POST("/v1/discussions/{discussionId}/posts", { params: { path: { discussionId: id } }, body })),
    onSuccess: () => refresh(),
  })
}

export function useBulkDiscussions() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: DiscussionBulkChange) => unwrap(api.POST("/v1/discussions/bulk", { body })),
    onSuccess: () => refresh(),
  })
}

export type Moderation = "published" | "hidden" | "spam"

export function useModerate() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ postId, to }: { postId: string; to: Moderation }) =>
      to === "spam"
        ? unwrap(api.POST("/v1/discussion-posts/{postId}/spam", { params: { path: { postId } } }))
        : unwrap(api.PATCH("/v1/discussion-posts/{postId}", { params: { path: { postId } }, body: { state: to } })),
    onSuccess: () => refresh(),
  })
}

export function useMergeIdea(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (targetId: string) =>
      unwrap(
        api.POST("/v1/discussions/{discussionId}/merge", {
          params: { path: { discussionId: id } },
          body: { target_id: targetId },
        })
      ),
    onSuccess: () => refresh(),
  })
}

export function useVoters(id: string) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: [...keys.discussions(ws), "voters", id],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/discussions/{discussionId}/voters", {
          params: { path: { discussionId: id }, query: { cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useTurnIntoArticle(id: string) {
  return useMutation({
    mutationFn: (centerId: string) =>
      unwrap(
        api.POST("/v1/discussions/{discussionId}/article", {
          params: { path: { discussionId: id } },
          body: { center_id: centerId },
        })
      ),
  })
}
