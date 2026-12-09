import { useQuery } from "@tanstack/react-query"

import { useChange } from "@/features/settings/queries"
import { api, unwrap, type AssignmentMode, type Team } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useInvites() {
  const { workspaceId: ws, canManage } = useSession()
  return useQuery({
    queryKey: keys.invites(ws),
    queryFn: () => unwrap(api.GET("/v1/invites")).then((r) => r.items),
    enabled: canManage,
  })
}

export function useSaveTeam(team: Team) {
  const { workspaceId: ws } = useSession()
  return useChange(
    (body: {
      name?: string
      description?: string
      handle?: string | null
      assignment_mode?: AssignmentMode
      assignment_cap?: number | null
    }) => unwrap(api.PATCH("/v1/teams/{teamId}", { params: { path: { teamId: team.id } }, body })),
    keys.teams(ws)
  )
}
