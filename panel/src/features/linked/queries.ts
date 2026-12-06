import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type LinkSubject = { kind: "idea"; id: string } | { kind: "incident"; id: string; pageId: string }

function useSubjectKeys(s: LinkSubject) {
  const { workspaceId: ws } = useSession()
  return {
    list: s.kind === "idea" ? keys.roadmapLinkedList(ws, s.id) : keys.statusLinkedList(ws, s.pageId, s.id),
    reply: (id: string, part: string) =>
      s.kind === "idea" ? keys.roadmapReply(ws, s.id, id, part) : keys.statusReply(ws, s.id, id, part),
  }
}

export function useLinked(s: LinkSubject) {
  return useInfiniteQuery({
    queryKey: useSubjectKeys(s).list,
    queryFn: ({ pageParam: cursor }) =>
      s.kind === "idea"
        ? unwrap(api.GET("/v1/conversations", { params: { query: { idea_id: s.id, cursor, limit: 100 } } }))
        : unwrap(
            api.GET("/v1/status-pages/{pageId}/incidents/{incidentId}/conversations", {
              params: { path: { pageId: s.pageId, incidentId: s.id }, query: { cursor, limit: 100 } },
            })
          ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useLinkMutations(s: LinkSubject) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const done = (_: unknown, conversationId: string) => {
    void qc.invalidateQueries({ queryKey: keys.conversation(ws, conversationId) })
    if (s.kind === "incident") return qc.invalidateQueries({ queryKey: keys.statusLinked(ws) })
    void qc.invalidateQueries({ queryKey: keys.discussions(ws) })
    void qc.invalidateQueries({ queryKey: keys.conversationLists(ws) })
    return qc.invalidateQueries({ queryKey: keys.roadmap(ws) })
  }
  return {
    link: useMutation({
      mutationFn: (conversationId: string) =>
        s.kind === "idea"
          ? unwrap(
              api.PUT("/v1/discussions/{discussionId}/conversations/{conversationId}", {
                params: { path: { discussionId: s.id, conversationId } },
              })
            )
          : unwrap(
              api.PUT("/v1/status-pages/{pageId}/incidents/{incidentId}/conversations/{conversationId}", {
                params: { path: { pageId: s.pageId, incidentId: s.id, conversationId } },
              })
            ),
      onSuccess: done,
    }),
    unlink: useMutation({
      mutationFn: (conversationId: string) =>
        s.kind === "idea"
          ? unwrap(
              api.DELETE("/v1/discussions/{discussionId}/conversations/{conversationId}", {
                params: { path: { discussionId: s.id, conversationId } },
              })
            )
          : unwrap(
              api.DELETE("/v1/status-pages/{pageId}/incidents/{incidentId}/conversations/{conversationId}", {
                params: { path: { pageId: s.pageId, incidentId: s.id, conversationId } },
              })
            ),
      onSuccess: done,
    }),
  }
}

export function useReplyToLinked(s: LinkSubject) {
  return useMutation({
    mutationFn: (body: { body: string; close: boolean }) =>
      s.kind === "idea"
        ? unwrap(
            api.POST("/v1/discussions/{discussionId}/linked-replies", {
              params: { path: { discussionId: s.id } },
              body,
            })
          )
        : unwrap(
            api.POST("/v1/status-pages/{pageId}/incidents/{incidentId}/reply", {
              params: { path: { pageId: s.pageId, incidentId: s.id } },
              body,
            })
          ),
  })
}

function getReply(s: LinkSubject, replyId: string, query: { cursor?: string; limit: number }) {
  return s.kind === "idea"
    ? unwrap(
        api.GET("/v1/discussions/{discussionId}/linked-replies/{replyId}", {
          params: { path: { discussionId: s.id, replyId }, query },
        })
      )
    : unwrap(
        api.GET("/v1/status-pages/{pageId}/incidents/{incidentId}/replies/{replyId}", {
          params: { path: { pageId: s.pageId, incidentId: s.id, replyId }, query },
        })
      )
}

export function useReplyCounts(s: LinkSubject, replyId: string) {
  return useQuery({
    queryKey: useSubjectKeys(s).reply(replyId, "counts"),
    queryFn: () => getReply(s, replyId, { limit: 1 }),
    retry: false,
  })
}

export function useReplyOutcomes(s: LinkSubject, replyId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: useSubjectKeys(s).reply(replyId, "items"),
    queryFn: ({ pageParam }) => getReply(s, replyId, { cursor: pageParam, limit: 100 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled,
  })
}
