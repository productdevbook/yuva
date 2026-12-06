import { useQuery } from "@tanstack/react-query"

import { useChange } from "@/features/settings/queries"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useGrants() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.oauthGrants(ws),
    queryFn: () => unwrap(api.GET("/v1/oauth/grants")).then((r) => r.items),
    refetchOnWindowFocus: "always",
  })
}

export function useRevokeGrant() {
  const { workspaceId: ws } = useSession()
  return useChange(
    (oauthGrantId: string) =>
      unwrap(api.DELETE("/v1/oauth/grants/{oauthGrantId}", { params: { path: { oauthGrantId } } })),
    keys.oauthGrants(ws)
  )
}
