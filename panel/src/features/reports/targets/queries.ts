import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { TargetMetric } from "@/features/reports/targets/targets"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function useTargetList() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.stats(ws), "targets"],
    queryFn: () => unwrap(api.GET("/v1/report-targets")).then((r) => r.items),
  })
}

export function useSaveTargets() {
  const { workspaceId: ws } = useSession()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { inbox_id: string | null; targets: { metric: TargetMetric; value: number }[] }) =>
      unwrap(api.PUT("/v1/report-targets", { body })),
    onSuccess: (r) => {
      qc.setQueryData([...keys.stats(ws), "targets"], r.items)
      void qc.invalidateQueries({ queryKey: keys.stats(ws) })
      void qc.invalidateQueries({ queryKey: keys.home(ws) })
    },
  })
}
