import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { dayStart } from "@/features/settings/workspace/days"
import { api, unwrap, type ConversationExport, type ConversationExportCreate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type ExportForm = {
  format: ConversationExport["format"]
  inboxId: string
  contactId?: string
  from: string
  to: string
  notes: boolean
}

export const exportUnfinished = (e: ConversationExport) => e.state === "pending" || e.state === "running"

export const exportDatesValid = (f: Pick<ExportForm, "from" | "to">) => !f.from || !f.to || f.from <= f.to

export function exportInput(f: ExportForm): ConversationExportCreate {
  return {
    format: f.format,
    include_notes: f.notes,
    ...(f.inboxId ? { inbox_id: f.inboxId } : {}),
    ...(f.contactId ? { contact_id: f.contactId } : {}),
    ...(f.from ? { since: dayStart(f.from) } : {}),
    ...(f.to ? { until: dayStart(f.to, 1) } : {}),
  }
}

export function exportDownloadUrl(id: string, ws: string) {
  return `/v1/conversation-exports/${encodeURIComponent(id)}/download?workspace_id=${encodeURIComponent(ws)}`
}

export function conversationExportsQuery(ws: string) {
  return queryOptions({
    queryKey: keys.conversationExports(ws),
    queryFn: () => unwrap(api.GET("/v1/conversation-exports")).then((r) => r.items),
    refetchInterval: (q) => (q.state.data?.some(exportUnfinished) ? 3_000 : false),
  })
}

export function useConversationExports() {
  const { workspaceId: ws, canManage } = useSession()
  return useQuery({ ...conversationExportsQuery(ws), enabled: canManage })
}

export function useConversationExportActions() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const refresh = () => qc.invalidateQueries({ queryKey: keys.conversationExports(ws) })
  return {
    create: useMutation({
      mutationFn: (body: ConversationExportCreate) => unwrap(api.POST("/v1/conversation-exports", { body })),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (exportId: string) =>
        unwrap(api.DELETE("/v1/conversation-exports/{exportId}", { params: { path: { exportId } } })),
      onSettled: refresh,
    }),
  }
}
