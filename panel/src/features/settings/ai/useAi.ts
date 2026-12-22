import { useQuery, useQueryClient } from "@tanstack/react-query"

import { api, ApiError, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const isOff = (error: unknown) => error instanceof ApiError && error.status === 404

const SETTLED = { retryOnMount: false, refetchOnWindowFocus: false }

export function useAi(poll = false, enabled = true) {
  const { workspaceId: ws } = useSession()
  const off = isOff(useQueryClient().getQueryState(keys.ai(ws))?.error)
  return useQuery({
    queryKey: keys.ai(ws),
    queryFn: () => unwrap(api.GET("/v1/ai")),
    staleTime: poll ? 0 : 5 * 60_000,
    refetchInterval: poll && 30_000,
    enabled,
    ...(off && SETTLED),
  })
}

export function useAiOff(ask = true) {
  return isOff(useAi(false, ask).error)
}
