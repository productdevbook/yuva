import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useAi(poll = false, enabled = true) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.ai(ws),
    queryFn: () => unwrap(api.GET("/v1/ai")),
    staleTime: poll ? 0 : 5 * 60_000,
    refetchInterval: poll && 30_000,
    enabled,
  })
}
