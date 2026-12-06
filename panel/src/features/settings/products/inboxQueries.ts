import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type Inbox, type InboxUpdate } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

export function useInbox(inboxId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.inboxes(ws), inboxId],
    queryFn: () => unwrap(api.GET("/v1/inboxes/{inboxId}", { params: { path: { inboxId } } })),
    enabled: inboxId !== "new",
  })
}

export function useSaveInbox(inbox: Inbox) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: InboxUpdate) =>
      unwrap(api.PATCH("/v1/inboxes/{inboxId}", { params: { path: { inboxId: inbox.id } }, body })),
    onSuccess: (data) => {
      qc.setQueryData([...keys.inboxes(ws), inbox.id], data)
      void qc.invalidateQueries({ queryKey: keys.inboxes(ws), exact: true })
      void qc.invalidateQueries({ queryKey: keys.signatures(ws) })
    },
  })
}

export function useLinkMailbox(productId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (inboxId: string) =>
      unwrap(
        api.PATCH("/v1/inboxes/{inboxId}", { params: { path: { inboxId } }, body: { product_inbox_id: productId } })
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.inboxes(ws) }),
  })
}

export function useInboxChannels() {
  const { workspaceId: ws } = useSession()
  const inboxes = useInboxes().data ?? []
  const results = useQueries({
    queries: inboxes.map((i) => ({
      queryKey: keys.channels(ws, i.id),
      queryFn: () =>
        unwrap(api.GET("/v1/inboxes/{inboxId}/channels", { params: { path: { inboxId: i.id } } })).then((r) => r.items),
      staleTime: 5 * 60_000,
    })),
  })
  return inboxes.map((inbox, i) => ({ inbox, channels: results[i]?.data }))
}
