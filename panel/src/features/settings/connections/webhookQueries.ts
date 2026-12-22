import { useQuery, useQueryClient } from "@tanstack/react-query"

import { api, ApiError, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useWebhook(id: string) {
  const { workspaceId: ws, canManage } = useSession()
  return useQuery({
    queryKey: keys.webhook(ws, id),
    queryFn: () => unwrap(api.GET("/v1/webhooks/{webhookId}", { params: { path: { webhookId: id } } })),
    enabled: canManage,
  })
}

export function useRefreshLog(endpointId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return () => {
    void qc.invalidateQueries({ queryKey: ["ws", ws, "webhooks", "deliveries", endpointId] })
    void qc.invalidateQueries({ queryKey: keys.webhookAttempts(ws, endpointId) })
    void qc.invalidateQueries({ queryKey: ["ws", ws, "webhooks", "delivery", endpointId] })
    void qc.invalidateQueries({ queryKey: keys.webhook(ws, endpointId) })
  }
}

export function urlProblem(err: unknown): "private" | "invalid" | null {
  if (!(err instanceof ApiError) || err.status !== 400 || !err.detail) return null
  if (/private|loopback|link-local/.test(err.detail)) return "private"
  if (/\burl\b/.test(err.detail)) return "invalid"
  return null
}

export function validUrl(raw: string) {
  const value = raw.trim()
  if (!value || value.length > 2000) return false
  try {
    const u = new URL(value)
    return (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password && !!u.hostname
  } catch {
    return false
  }
}
