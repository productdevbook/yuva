import { useQuery } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export type Period = 7 | 14 | 30

export function useHome(productId = "", days: Period = 14) {
  const { workspaceId: ws } = useSession()
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return useQuery({
    queryKey: [...keys.home(ws), days, productId, timezone],
    placeholderData: (previous, query) =>
      query?.queryKey.at(-2) === productId && query.queryKey.includes(ws) ? previous : undefined,
    queryFn: () =>
      unwrap(api.GET("/v1/home", { params: { query: { days, timezone, product_inbox_id: productId || undefined } } })),
  })
}
