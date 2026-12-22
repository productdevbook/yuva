import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useMySignatures() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.signatures(ws),
    queryFn: () => unwrap(api.GET("/v1/me/signatures")).then((r) => r.items),
    staleTime: 60_000,
  })
}

export function useMyAddresses(enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.myAddresses(ws),
    queryFn: () => unwrap(api.GET("/v1/me/addresses")).then((r) => r.items),
    staleTime: 60_000,
    enabled,
  })
}

export function useChange<V = void, R = unknown>(run: (value: V) => Promise<R>, ...refresh: QueryKey[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      for (const queryKey of refresh) void qc.invalidateQueries({ queryKey })
    },
  })
}

export function useWorkspaceSettings() {
  const { workspaceId: ws } = useSession()
  return useQuery({ queryKey: keys.workspace(ws), queryFn: () => unwrap(api.GET("/v1/workspace")) })
}

export function useWebhooks(inboxId?: string, enabled = true) {
  const { workspaceId: ws, canManage } = useSession()
  return useQuery({
    queryKey: keys.webhookList(ws, inboxId ?? ""),
    queryFn: () =>
      unwrap(api.GET("/v1/webhooks", { params: { query: inboxId ? { inbox_id: inboxId } : {} } })).then((r) => r.items),
    enabled: enabled && canManage,
  })
}
