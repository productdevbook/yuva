import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type Broadcast, type BroadcastSignoffAnswer, type BroadcastSignoffRequest } from "@/lib/api"
import { keys } from "@/lib/keys"
import { setBroadcast } from "@/lib/live"
import { useSession } from "@/lib/session"

export function useSignoff(b: Broadcast, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.broadcastSignoff(ws, b.id, b.updated_at),
    queryFn: () => unwrap(api.GET("/v1/broadcasts/{broadcastId}/signoff", { params: { path: { broadcastId: b.id } } })),
    enabled: enabled && b.kind === "once" && b.state === "draft",
  })
}

function useRefresh(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return () => {
    void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "signoff", id] })
    void qc.invalidateQueries({ queryKey: keys.broadcast(ws, id) })
    void qc.invalidateQueries({ queryKey: keys.broadcastReview(ws, id) })
    void qc.invalidateQueries({ queryKey: [...keys.broadcasts(ws), "pages"] })
  }
}

export function useRequestSignoff(id: string) {
  const refresh = useRefresh(id)
  return useMutation({
    mutationFn: (body: BroadcastSignoffRequest) =>
      unwrap(api.POST("/v1/broadcasts/{broadcastId}/signoff", { params: { path: { broadcastId: id } }, body })),
    onSuccess: refresh,
  })
}

export function useWithdrawSignoff(id: string) {
  const refresh = useRefresh(id)
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE("/v1/broadcasts/{broadcastId}/signoff", { params: { path: { broadcastId: id } } })),
    onSuccess: refresh,
  })
}

export function useAnswerSignoff(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const refresh = useRefresh(id)
  return useMutation({
    mutationFn: (body: BroadcastSignoffAnswer) =>
      unwrap(api.POST("/v1/broadcasts/{broadcastId}/signoff/answer", { params: { path: { broadcastId: id } }, body })),
    onSuccess: (b) => setBroadcast(qc, ws, b),
    onSettled: refresh,
  })
}
