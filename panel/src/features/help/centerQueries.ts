import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"

import {
  api,
  unwrap,
  type HelpCenterCreate,
  type HelpCenterUpdate,
  type HelpCollectionCreate,
  type HelpCollectionUpdate,
  type HelpImportCreate,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useRealtimeStatus } from "@/lib/realtime"
import { useSession } from "@/lib/session"

export const articleLink = (centerId: string, articleId: string, locale?: string) =>
  `/knowledge/${centerId}/articles/${articleId}${locale ? `?locale=${encodeURIComponent(locale)}` : ""}`

export function useRefresh() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return () => qc.invalidateQueries({ queryKey: keys.help(ws) })
}

export function useHelpCenters(enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpCenters(ws),
    queryFn: () => unwrap(api.GET("/v1/help-centers")).then((r) => r.items),
    enabled,
    retry: false,
  })
}

export function useCreateHelpCenter() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: HelpCenterCreate) => unwrap(api.POST("/v1/help-centers", { body })),
    onSuccess: refresh,
  })
}

export function useUpdateHelpCenter(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: HelpCenterUpdate) =>
      unwrap(api.PATCH("/v1/help-centers/{centerId}", { params: { path: { centerId: id } }, body })),
    onSuccess: refresh,
  })
}

export function useDeleteHelpCenter(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/help-centers/{centerId}", { params: { path: { centerId: id } } })),
    onSuccess: () => {
      qc.removeQueries({ predicate: (q) => q.queryKey.includes(id) })
      return qc.invalidateQueries({ queryKey: keys.helpCenters(ws) })
    },
  })
}

export function useHelpCollections(centerId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpCollections(ws, centerId),
    queryFn: () =>
      unwrap(api.GET("/v1/help-centers/{centerId}/collections", { params: { path: { centerId } } })).then(
        (r) => r.items
      ),
    enabled: !!centerId,
  })
}

export function useCollectionMutations(centerId: string) {
  const refresh = useRefresh()
  const path = { centerId }
  return {
    create: useMutation({
      mutationFn: (body: HelpCollectionCreate) =>
        unwrap(api.POST("/v1/help-centers/{centerId}/collections", { params: { path }, body })),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; body: HelpCollectionUpdate }) =>
        unwrap(
          api.PATCH("/v1/help-centers/{centerId}/collections/{collectionId}", {
            params: { path: { ...path, collectionId: v.id } },
            body: v.body,
          })
        ),
      onSuccess: refresh,
    }),
    reorder: useMutation({
      mutationFn: (moves: { id: string; position: number; parent_id?: string | null }[]) =>
        Promise.all(
          moves.map((m) =>
            unwrap(
              api.PATCH("/v1/help-centers/{centerId}/collections/{collectionId}", {
                params: { path: { ...path, collectionId: m.id } },
                body: { position: m.position, ...(m.parent_id !== undefined ? { parent_id: m.parent_id } : {}) },
              })
            )
          )
        ),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        unwrap(
          api.DELETE("/v1/help-centers/{centerId}/collections/{collectionId}", {
            params: { path: { ...path, collectionId: id } },
          })
        ),
      onSuccess: refresh,
    }),
  }
}

export function useHelpReport(centerId: string, days: 7 | 30 | 90) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpReport(ws, centerId, days),
    queryFn: () =>
      unwrap(api.GET("/v1/help-centers/{centerId}/report", { params: { path: { centerId }, query: { days } } })),
    enabled: !!centerId,
  })
}

export function useHelpPreview(centerId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.helpCenter(ws, centerId), "preview"],
    queryFn: async () => {
      const { data, response } = await api.GET("/v1/help-centers/{centerId}/preview", {
        params: { path: { centerId }, query: { view: "home" } },
        parseAs: "text",
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return data as string
    },
    enabled,
    gcTime: 0,
  })
}

export function useHelpImports(centerId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const live = useRealtimeStatus() === "live"
  useEffect(() => {
    if (live) void qc.invalidateQueries({ queryKey: keys.helpImports(ws, centerId) })
  }, [live, ws, centerId, qc])
  return useInfiniteQuery({
    queryKey: keys.helpImports(ws, centerId),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/help-centers/{centerId}/imports", {
          params: { path: { centerId }, query: { cursor: pageParam, limit: 20 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useStartHelpImport(centerId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: HelpImportCreate) =>
      unwrap(api.POST("/v1/help-centers/{centerId}/imports", { params: { path: { centerId } }, body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.helpImports(ws, centerId) }),
  })
}

export function useCancelHelpImport(centerId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (importId: string) =>
      unwrap(
        api.DELETE("/v1/help-centers/{centerId}/imports/{importId}", { params: { path: { centerId, importId } } })
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.helpImports(ws, centerId) }),
  })
}

export function useHelpImportRedirects(centerId: string, importId: string) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.helpImportRedirects(ws, centerId, importId),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/help-centers/{centerId}/imports/{importId}/redirects", {
          params: { path: { centerId, importId }, query: { cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useMigrationSources() {
  const { workspaceId: ws, canManage } = useSession()
  return useQuery({
    queryKey: [...keys.migrationPages(ws), "zendesk"],
    queryFn: () => unwrap(api.GET("/v1/migrations", { params: { query: { limit: 50 } } })),
    select: (page) => page.items.filter((m) => m.source === "zendesk" && m.credentials && !m.credentials_deleted_at),
    enabled: canManage,
  })
}
