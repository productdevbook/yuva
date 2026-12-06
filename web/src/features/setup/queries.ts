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

export function useHome(enabled = true, days: 7 | 14 = 14, productId = "") {
  const { workspaceId: ws } = useSession()
  const timezone = browserTimezone()
  return useQuery({
    queryKey: [...keys.home(ws), days, productId, timezone],
    queryFn: () =>
      unwrap(api.GET("/v1/home", { params: { query: { days, timezone, product_inbox_id: productId || undefined } } })),
    enabled,
    placeholderData: keepPreviousData,
  })
}
