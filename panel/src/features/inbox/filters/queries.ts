import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { hostOf } from "@/lib/source"
import { useChannelMap } from "@/lib/workspace"

export function useSites(inboxId: string): [string, string][] {
  const { workspaceId: ws } = useSession()
  const docs = useQuery({
    queryKey: keys.docsSites(ws, inboxId, 90),
    queryFn: () =>
      unwrap(api.GET("/v1/docs/sites", { params: { query: { inbox_id: inboxId || undefined, days: 90 } } })),
  }).data?.items
  const channels = useChannelMap()
  return useMemo(() => {
    const names = new Map<string, string>()
    for (const s of docs ?? []) names.set(s.origin, hostOf(s.origin))
    for (const ch of channels.values()) {
      if (ch.kind !== "chat" || (inboxId && ch.inbox_id !== inboxId)) continue
      for (const origin of ch.chat?.allowed_origins ?? []) names.set(origin, hostOf(origin))
    }
    return [...names].toSorted((a, b) => a[1].localeCompare(b[1]))
  }, [docs, channels, inboxId])
}

export function useSentBroadcasts(inboxId: string): [string, string][] {
  const { workspaceId: ws } = useSession()
  const items = useQuery({
    queryKey: [...keys.broadcastPages(ws, inboxId, ""), "filter"],
    queryFn: () =>
      unwrap(
        api.GET("/v1/broadcasts", {
          params: {
            query: {
              inbox_id: inboxId || undefined,
              state: ["sending", "active", "paused", "sent", "cancelled"],
              limit: 100,
            },
          },
        })
      ).then((r) => r.items),
    staleTime: 60_000,
  }).data
  return (items ?? []).map((b) => [b.id, b.name])
}
