import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  } catch {
    return "UTC"
  }
}

export function useSetupState(enabled = true) {
  const { workspaceId: ws } = useSession()
  const timezone = browserTimezone()
  return useQuery({
    queryKey: [...keys.home(ws), 14, "", timezone],
    queryFn: () => unwrap(api.GET("/v1/home", { params: { query: { days: 14, timezone } } })),
    enabled,
    placeholderData: keepPreviousData,
  })
}
