import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  api,
  unwrap,
  type Discussion,
  type DiscussionDetail,
  type IdeaStage,
  type RoadmapBoard,
  type RoadmapBoardCreate,
  type RoadmapBoardUpdate,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export const PROGRESS = {
  ideas: undefined,
  planned: "planned",
  in_progress: "in_progress",
  shipped: "done",
  closed: "wont_do",
} as const satisfies Record<IdeaStage, string | undefined>

function useRefresh() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.roadmap(ws) }),
      qc.invalidateQueries({ queryKey: keys.discussions(ws) }),
      qc.invalidateQueries({ queryKey: keys.conversationLists(ws) }),
    ])
}

export type Board = RoadmapBoard & { published: boolean }

const withPublished = (items: RoadmapBoard[]): Board[] => items.map((b) => ({ ...b, published: b.public }))

export function useBoards() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.roadmapBoards(ws),
    queryFn: () => unwrap(api.GET("/v1/roadmap-boards")).then((r) => r.items),
    select: withPublished,
    retry: false,
  })
}

export function useCreateBoard() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: RoadmapBoardCreate) => unwrap(api.POST("/v1/roadmap-boards", { body })),
    onSuccess: refresh,
  })
}

export function useUpdateBoard(boardId: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ published, ...body }: RoadmapBoardUpdate & { published?: boolean }) =>
      unwrap(
        api.PATCH("/v1/roadmap-boards/{boardId}", {
          params: { path: { boardId } },
          body: published === undefined ? body : { ...body, public: published },
        })
      ),
    onSuccess: refresh,
  })
}

export function useDeleteBoard(boardId: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/roadmap-boards/{boardId}", { params: { path: { boardId } } })),
    onSuccess: refresh,
  })
}

export function useIdeas(f: { board_id?: string; stage?: IdeaStage; state: "published" | "pending"; q?: string }) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: [...keys.roadmap(ws), "scope", f],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/discussions", {
          params: { query: { kind: "idea", sort: "votes", ...f, cursor: pageParam, limit: 25 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export type Ideas = ReturnType<typeof useIdeas>

export const ideasIn = (list: Ideas, boards: RoadmapBoard[]): Discussion[] =>
  list.data?.pages.flatMap((p) => p.items).filter((d) => boards.some((b) => b.id === d.board_id)) ?? []

export function useCreateIdea() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: { board_id: string; title: string; body: string }) =>
      unwrap(api.POST("/v1/discussions", { body: { kind: "idea", ...body } })),
    onSuccess: refresh,
  })
}

export function useMoveIdea(id: string) {
  const refresh = useRefresh()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: { stage: IdeaStage; comment?: string }) =>
      unwrap(api.POST("/v1/discussions/{discussionId}/stage", { params: { path: { discussionId: id } }, body })),
    onSuccess: (r) => {
      qc.setQueryData<DiscussionDetail>(keys.discussion(ws, id), (old) => old && { ...old, discussion: r.discussion })
      return refresh()
    },
  })
}

export function useStageChanges(id: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.roadmapChanges(ws, id),
    queryFn: () =>
      unwrap(api.GET("/v1/discussions/{discussionId}/stage-changes", { params: { path: { discussionId: id } } })).then(
        (r) => r.items
      ),
  })
}

export function useUnlinkIssue(discussionId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (issueLinkId: string) =>
      unwrap(
        api.DELETE("/v1/discussions/{discussionId}/issues/{issueLinkId}", {
          params: { path: { discussionId, issueLinkId } },
        })
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.discussions(ws) }),
  })
}
