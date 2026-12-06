import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  api,
  unwrap,
  type StatusCheckRange,
  type StatusMonitorCreate,
  type StatusMonitorUpdate,
  type StatusNotice,
} from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useRefresh } from "@/features/status/queries"

export function useStatusMonitors(pageId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.statusMonitors(ws, pageId),
    queryFn: () =>
      unwrap(api.GET("/v1/status-pages/{pageId}/monitors", { params: { path: { pageId } } })).then((r) => r.items),
  })
}

export function useMonitorChecks(pageId: string, monitorId: string) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.statusChecks(ws, pageId, monitorId),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/status-pages/{pageId}/monitors/{monitorId}/checks", {
          params: { path: { pageId, monitorId }, query: { cursor: pageParam, limit: 25 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useMonitorSummary(pageId: string, monitorId: string, range: StatusCheckRange, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    enabled: enabled && !!monitorId,
    queryKey: [...keys.statusChecks(ws, pageId, monitorId), "summary", range],
    queryFn: () =>
      unwrap(
        api.GET("/v1/status-pages/{pageId}/monitors/{monitorId}/checks/summary", {
          params: { path: { pageId, monitorId }, query: { range } },
        })
      ),
  })
}

export function useMonitorMutations(pageId: string) {
  const refresh = useRefresh()
  const path = { pageId }
  return {
    create: useMutation({
      mutationFn: (body: StatusMonitorCreate) =>
        unwrap(api.POST("/v1/status-pages/{pageId}/monitors", { params: { path }, body })),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: StatusMonitorUpdate & { id: string }) =>
        unwrap(
          api.PATCH("/v1/status-pages/{pageId}/monitors/{monitorId}", {
            params: { path: { ...path, monitorId: id } },
            body,
          })
        ),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        unwrap(
          api.DELETE("/v1/status-pages/{pageId}/monitors/{monitorId}", {
            params: { path: { ...path, monitorId: id } },
          })
        ),
      onSuccess: refresh,
    }),
    rotate: useMutation({
      mutationFn: (id: string) =>
        unwrap(
          api.POST("/v1/status-pages/{pageId}/monitors/{monitorId}/token", {
            params: { path: { ...path, monitorId: id } },
          })
        ),
      onSuccess: refresh,
    }),
  }
}

export function useNoticeReach(pageId: string, componentIds: string[], enabled: boolean) {
  const { workspaceId: ws } = useSession()
  const ids = [...componentIds].sort()
  return useQuery({
    queryKey: keys.statusReach(ws, pageId, ids),
    queryFn: () =>
      unwrap(
        api.GET("/v1/status-pages/{pageId}/notice-reach", {
          params: { path: { pageId }, query: { component_id: ids.length ? ids : undefined } },
        })
      ).then((r) => r.subscribers),
    enabled,
  })
}

export function useStatusNotices(pageId: string, incidentId: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.statusNotices(ws, pageId, incidentId),
    queryFn: () =>
      unwrap(
        api.GET("/v1/status-pages/{pageId}/notices", {
          params: { path: { pageId }, query: { incident_id: incidentId, limit: 100 } },
        })
      ).then((r) => r.items),
    enabled,
  })
}

export function useCancelNotice(pageId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST("/v1/status-pages/{pageId}/notices/{noticeId}/cancel", {
          params: { path: { pageId, noticeId: id } },
        })
      ),
    onSuccess: (n: StatusNotice) => qc.invalidateQueries({ queryKey: keys.statusNotices(ws, pageId, n.incident_id) }),
  })
}
