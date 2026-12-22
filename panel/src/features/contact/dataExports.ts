import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type ContactDataExport, type ContactDataExportCreate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export const dataExportUnfinished = (e: ContactDataExport) => e.status === "queued" || e.status === "running"

export function dataExportsQuery(ws: string, contactId: string) {
  return queryOptions({
    queryKey: keys.contactDataExports(ws, contactId),
    queryFn: () => unwrap(api.GET("/v1/contacts/{contactId}/data-exports", { params: { path: { contactId } } })),
    refetchInterval: (q) => (q.state.data?.items.some(dataExportUnfinished) ? 3_000 : false),
  })
}

export function useDataExports(contactId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery(dataExportsQuery(ws, contactId))
}

export function useDataExportActions(contactId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const refresh = () => qc.invalidateQueries({ queryKey: keys.contactDataExports(ws, contactId) })
  return {
    create: useMutation({
      mutationFn: (body: ContactDataExportCreate) =>
        unwrap(api.POST("/v1/contacts/{contactId}/data-exports", { params: { path: { contactId } }, body })),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (exportId: string) =>
        unwrap(
          api.DELETE("/v1/contacts/{contactId}/data-exports/{exportId}", {
            params: { path: { contactId, exportId } },
          })
        ),
      onSettled: refresh,
    }),
  }
}
