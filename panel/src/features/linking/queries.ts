import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  api,
  unwrap,
  type Conversation,
  type DiscussionFromConversation,
  type IssueLinkCreate,
  type StatusIncident,
  type StatusPage,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type OpenIncident = { page: StatusPage; incident: StatusIncident }

export function useOpenIncidents() {
  const { workspaceId: ws } = useSession()
  const pages = useQuery({
    queryKey: keys.statusPages(ws, ""),
    queryFn: () => unwrap(api.GET("/v1/status-pages")).then((r) => r.items),
  })
  const results = useQueries({
    queries: (pages.data ?? []).map((page) => ({
      queryKey: keys.statusIncidents(ws, page.id, true),
      queryFn: () =>
        unwrap(
          api.GET("/v1/status-pages/{pageId}/incidents", {
            params: { path: { pageId: page.id }, query: { open: true, limit: 50 } },
          })
        ),
    })),
  })
  const items: OpenIncident[] = (pages.data ?? []).flatMap((page, i) =>
    (results[i]?.data?.items ?? [])
      .filter(({ state }) => state !== "resolved" && state !== "completed")
      .map((incident) => ({ page, incident }))
  )
  return {
    items,
    pages: pages.data?.length ?? 0,
    pending: pages.isPending || results.some((r) => r.isPending),
    error: pages.error ?? results.find((r) => r.error)?.error,
  }
}

const PARALLEL = 4

export function useLinkIncident() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: async ({ page, incident, ids }: OpenIncident & { ids: string[] }) => {
      const queue = [...ids]
      const worker = async () => {
        for (let id = queue.shift(); id; id = queue.shift())
          await unwrap(
            api.PUT("/v1/status-pages/{pageId}/incidents/{incidentId}/conversations/{conversationId}", {
              params: { path: { pageId: page.id, incidentId: incident.id, conversationId: id } },
            })
          )
      }
      await Promise.all(Array.from({ length: Math.min(PARALLEL, ids.length) }, worker))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.statusLinked(ws) }),
  })
}

export function useIdeas(inboxId: string, q: string) {
  const { workspaceId: ws } = useSession()
  const boards = useQuery({
    queryKey: keys.roadmapBoards(ws),
    queryFn: () => unwrap(api.GET("/v1/roadmap-boards")).then((r) => r.items),
    retry: false,
  })
  const board = boards.data?.find((b) => b.inbox_id === inboxId)
  const text = q.trim()
  const ideas = useQuery({
    queryKey: keys.roadmapIdeas(ws, { board_id: board?.id ?? "", state: "published", q: text }),
    queryFn: () =>
      unwrap(
        api.GET("/v1/discussions", {
          params: {
            query: {
              kind: "idea",
              board_id: board!.id,
              state: "published",
              sort: "votes",
              q: text || undefined,
              limit: 20,
            },
          },
        })
      ).then((r) => r.items),
    enabled: !!board,
    placeholderData: (old) => old,
  })
  return {
    board,
    ideas: ideas.data ?? [],
    pending: boards.isPending || (!!board && ideas.isPending),
    error: boards.error ?? ideas.error,
  }
}

export function useLinkIdea({ id: conversationId }: { id: string }) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (discussionId: string) =>
      unwrap(
        api.PUT("/v1/discussions/{discussionId}/conversations/{conversationId}", {
          params: { path: { discussionId, conversationId } },
        })
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.conversation(ws, conversationId) })
      void qc.invalidateQueries({ queryKey: keys.roadmap(ws) })
      void qc.invalidateQueries({ queryKey: keys.conversationLists(ws) })
    },
  })
}

export function useStartDiscussion({ id: conversationId }: Conversation) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: DiscussionFromConversation) =>
      unwrap(api.POST("/v1/conversations/{conversationId}/discussion", { params: { path: { conversationId } }, body })),
    onSuccess: () => {
      for (const queryKey of [
        keys.conversation(ws, conversationId),
        keys.discussions(ws),
        keys.docs(ws),
        keys.roadmap(ws),
      ])
        void qc.invalidateQueries({ queryKey })
    },
  })
}

export function useDocsPages(inboxId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.docsPages(ws, inboxId, "", 90, "activity"), "first"],
    queryFn: () =>
      unwrap(
        api.GET("/v1/docs/pages", { params: { query: { inbox_id: inboxId, days: 90, sort: "activity", limit: 50 } } })
      ).then((r) => r.items),
    enabled,
  })
}

export function useIssueIntegrations() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.issueIntegrations(ws),
    queryFn: () => unwrap(api.GET("/v1/issue-integrations")).then((r) => r.items),
    retry: false,
  })
}

export type IssueSubject = { kind: "conversation" | "idea"; id: string }

export function useAddIssue({ kind, id }: IssueSubject) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: IssueLinkCreate) =>
      unwrap(
        kind === "idea"
          ? api.POST("/v1/discussions/{discussionId}/issues", { params: { path: { discussionId: id } }, body })
          : api.POST("/v1/conversations/{conversationId}/issues", { params: { path: { conversationId: id } }, body })
      ),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: kind === "idea" ? keys.discussions(ws) : keys.conversation(ws, id) }),
  })
}
