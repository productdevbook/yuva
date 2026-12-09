import { useQuery } from "@tanstack/react-query"

import { api, unwrap, type DeliverabilityCheck } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function channelLink(inboxId: string, channelId: string, hash: string) {
  return `/settings/inboxes/${inboxId}/channels/${channelId}#${hash}`
}

export function isChecking(c: DeliverabilityCheck | null | undefined) {
  return c?.state === "queued" || c?.state === "sent"
}

export function deliverabilityQuery(ws: string, channelId: string | undefined) {
  return {
    queryKey: keys.deliverability(ws, channelId ?? ""),
    queryFn: async () => {
      const check = await unwrap(
        api.GET("/v1/channels/{channelId}/deliverability", { params: { path: { channelId: channelId! } } })
      )
      return check ?? null
    },
    enabled: !!channelId,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    refetchInterval: (q: { state: { data: DeliverabilityCheck | null | undefined } }) =>
      isChecking(q.state.data) ? 5000 : false,
  }
}

export function useDeliverability(channelId: string | undefined) {
  const { workspaceId: ws } = useSession()
  return useQuery(deliverabilityQuery(ws, channelId))
}
