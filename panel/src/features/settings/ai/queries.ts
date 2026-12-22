import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"

import { beingRead, changedDocument } from "@/features/settings/ai/changes"
import {
  api,
  unwrap,
  type Ai,
  type AiChannelInput,
  type AiConnectionInput,
  type AiDocument,
  type AiDocumentCreate,
  type AiDocumentUpdate,
  type AiInboxUpdate,
  type AiQuestion,
  type AiQuestionCreate,
  type AiQuestionUpdate,
  type AiTryRequest,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { uploadFile } from "@/lib/uploadFile"
import { isSupport, useInboxes } from "@/lib/workspace"

export function useAi(poll = false, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.ai(ws),
    queryFn: () => unwrap(api.GET("/v1/ai")),
    staleTime: poll ? 0 : 5 * 60_000,
    refetchInterval: poll && 30_000,
    enabled,
  })
}

export function useAiMutations() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const put = (data: Ai) => qc.setQueryData(keys.ai(ws), data)
  return {
    connect: useMutation({
      mutationFn: (body: AiConnectionInput) => unwrap(api.PUT("/v1/ai/connection", { body })),
      gcTime: 0,
      onSuccess: put,
    }),
    test: useMutation({
      mutationFn: () => unwrap(api.POST("/v1/ai/connection/test")),
      onSuccess: put,
    }),
    budget: useMutation({
      mutationFn: (monthly_budget_usd: number) => unwrap(api.PATCH("/v1/ai", { body: { monthly_budget_usd } })),
      onSuccess: put,
    }),
    remove: useMutation({
      mutationFn: () => unwrap(api.DELETE("/v1/ai/connection")),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: keys.aiInboxes(ws) })
        return qc.invalidateQueries({ queryKey: keys.ai(ws) })
      },
    }),
  }
}

export function inboxAi(ws: string, inboxId: string) {
  return {
    queryKey: keys.aiInbox(ws, inboxId),
    queryFn: () => unwrap(api.GET("/v1/inboxes/{inboxId}/ai", { params: { path: { inboxId } } })),
  }
}

export function useInboxAi(inboxId: string, poll = false) {
  const { workspaceId: ws } = useSession()
  return useQuery({ ...inboxAi(ws, inboxId), refetchInterval: poll && 5_000 })
}

export function useAgents() {
  const { workspaceId: ws } = useSession()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const found = useQueries({ queries: inboxes.map((i) => inboxAi(ws, i.id)) })
  return inboxes.map((inbox, n) => ({ inbox, ai: found[n].data }))
}

export function useSaveInboxAi(inboxId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: AiInboxUpdate) =>
      unwrap(api.PATCH("/v1/inboxes/{inboxId}/ai", { params: { path: { inboxId } }, body })),
    onSuccess: (data) => qc.setQueryData(keys.aiInbox(ws, inboxId), data),
  })
}

export function useSaveChannels(inboxId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: async (changes: [channelId: string, body: AiChannelInput][]) => {
      for (const [channelId, body] of changes)
        await unwrap(api.PUT("/v1/channels/{channelId}/ai", { params: { path: { channelId } }, body }))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.aiInbox(ws, inboxId) }),
  })
}

export function useAiDocuments(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.aiDocuments(ws, inboxId),
    queryFn: async () => {
      const items: AiDocument[] = []
      let cursor: string | undefined
      do {
        const page = await unwrap(
          api.GET("/v1/inboxes/{inboxId}/ai/documents", {
            params: { path: { inboxId }, query: { cursor, limit: 100 } },
          })
        )
        items.push(...page.items)
        cursor = page.next_cursor
      } while (cursor)
      return items
    },
    refetchInterval: (q) => (q.state.data?.some(beingRead) ? 3_000 : false),
  })
}

export function useAiDocument(documentId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.aiDocument(ws, documentId),
    queryFn: () => unwrap(api.GET("/v1/ai/documents/{documentId}", { params: { path: { documentId } } })),
    refetchInterval: (q) => (q.state.data && beingRead(q.state.data) ? 3_000 : false),
    enabled,
  })
}

export function useAiDocumentMutations(inboxId: string, documentId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const path = { documentId }
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.aiDocuments(ws, inboxId) })
    void qc.invalidateQueries({ queryKey: keys.aiInbox(ws, inboxId) })
  }
  const put = (data: AiDocument) => {
    qc.setQueryData(keys.aiDocument(ws, data.id), data)
    refresh()
  }
  const showTheirs = (err: unknown) => {
    const theirs = changedDocument(err)
    if (theirs) qc.setQueryData(keys.aiDocument(ws, documentId), theirs)
  }
  return {
    upload: useMutation({
      mutationFn: ({ file, ...options }: { file: File } & Parameters<typeof uploadFile>[2]) =>
        uploadFile<AiDocument>(
          documentId
            ? `/v1/ai/documents/${encodeURIComponent(documentId)}/file`
            : `/v1/inboxes/${encodeURIComponent(inboxId)}/ai/documents`,
          file,
          options
        ),
      onSuccess: put,
      onError: showTheirs,
    }),
    retry: useMutation({
      mutationFn: (confirm_cost_usd?: number) =>
        unwrap(
          api.POST("/v1/ai/documents/{documentId}/retry", {
            params: { path },
            body: confirm_cost_usd === undefined ? undefined : { confirm_cost_usd },
          })
        ),
      onSuccess: put,
    }),
    confirm: useMutation({
      mutationFn: (base_version: string) =>
        unwrap(api.POST("/v1/ai/documents/{documentId}/confirm", { params: { path }, body: { base_version } })),
      onSuccess: put,
      onError: showTheirs,
    }),
    create: useMutation({
      mutationFn: (body: AiDocumentCreate) =>
        unwrap(api.POST("/v1/inboxes/{inboxId}/ai/documents", { params: { path: { inboxId } }, body })),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (body: AiDocumentUpdate) =>
        unwrap(api.PATCH("/v1/ai/documents/{documentId}", { params: { path }, body })),
      onSuccess: put,
      onError: showTheirs,
    }),
    remove: useMutation({
      mutationFn: () => unwrap(api.DELETE("/v1/ai/documents/{documentId}", { params: { path } })),
      onSuccess: refresh,
    }),
  }
}

export function useCenterArticles(centerId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.aiArticles(ws, centerId),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/help-centers/{centerId}/articles", {
          params: { path: { centerId }, query: { cursor: pageParam, limit: 100 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled: enabled && !!centerId,
  })
}

export function useTryAi(inboxId: string) {
  return useMutation({
    mutationFn: (body: AiTryRequest) =>
      unwrap(api.POST("/v1/inboxes/{inboxId}/ai/try", { params: { path: { inboxId } }, body })),
  })
}

export function useAiQuestions(inboxId: string, poll = false) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.aiQuestions(ws, inboxId),
    queryFn: async () => {
      const items: AiQuestion[] = []
      let cursor: string | undefined
      do {
        const page = await unwrap(
          api.GET("/v1/inboxes/{inboxId}/ai/questions", {
            params: { path: { inboxId }, query: { cursor, limit: 100 } },
          })
        )
        items.push(...page.items)
        cursor = page.next_cursor
      } while (cursor)
      return items
    },
    refetchInterval: poll && 3_000,
  })
}

export function useAiQuestionMutations(inboxId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const queryKey = keys.aiQuestions(ws, inboxId)
  const refresh = () => void qc.invalidateQueries({ queryKey })
  return {
    create: useMutation({
      mutationFn: (body: AiQuestionCreate) =>
        unwrap(api.POST("/v1/inboxes/{inboxId}/ai/questions", { params: { path: { inboxId } }, body })),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: AiQuestionUpdate }) =>
        unwrap(api.PATCH("/v1/ai/questions/{questionId}", { params: { path: { questionId: id } }, body })),
      onSuccess: (saved) =>
        qc.setQueryData<AiQuestion[]>(queryKey, (all) => all?.map((q) => (q.id === saved.id ? saved : q))),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        unwrap(api.DELETE("/v1/ai/questions/{questionId}", { params: { path: { questionId: id } } })),
      onSettled: refresh,
    }),
  }
}

export function useQuestionRun(inboxId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const path = { inboxId }
  return {
    estimate: useQuery({
      queryKey: keys.aiQuestionRun(ws, inboxId),
      queryFn: () => unwrap(api.GET("/v1/inboxes/{inboxId}/ai/questions/run", { params: { path } })),
      staleTime: 0,
      gcTime: 0,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
    start: useMutation({
      mutationFn: (confirm_cost_usd: number) =>
        unwrap(api.POST("/v1/inboxes/{inboxId}/ai/questions/run", { params: { path }, body: { confirm_cost_usd } })),
      onSuccess: () => qc.invalidateQueries({ queryKey: keys.aiQuestions(ws, inboxId) }),
    }),
  }
}
