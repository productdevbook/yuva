import { useQueries } from "@tanstack/react-query"

import { api, unwrap, type Changelog } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useMailed(changelogs: Changelog[]) {
  const { workspaceId: ws } = useSession()
  const inboxes = [...new Set(changelogs.map((c) => c.inbox_id))]
  return useQueries({
    queries: inboxes.map((inboxId) => ({
      queryKey: [...keys.broadcastPages(ws, inboxId, "|"), "changelog"],
      queryFn: () => unwrap(api.GET("/v1/broadcasts", { params: { query: { inbox_id: inboxId, limit: 100 } } })),
    })),
    combine: (rs) => {
      const sent = new Map<string, number>()
      for (const b of rs.flatMap((r) => r.data?.items ?? []))
        if (b.changelog_entry_id)
          sent.set(b.changelog_entry_id, (sent.get(b.changelog_entry_id) ?? 0) + b.counts.recipients)
      return sent
    },
  })
}
