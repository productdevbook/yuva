import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useHome(productId = "", days: 7 | 14 = 14) {
  const { workspaceId: ws } = useSession()
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return useQuery({
    queryKey: [...keys.home(ws), days, productId, timezone],
    queryFn: () =>
      unwrap(api.GET("/v1/home", { params: { query: { days, timezone, product_inbox_id: productId || undefined } } })),
  })
}
